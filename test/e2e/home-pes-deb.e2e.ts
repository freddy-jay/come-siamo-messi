// I controlli di docs/comportamento-atteso.md per la home (HOME-01…42), /previsto-e-speso (PES-01…24)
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
import { stateTaxes } from "../../src/site/budget-items.ts";
import { assertComposition } from "./composition-geometry.ts";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import {
  FIRST_SCREEN,
  HEIGHTS,
  LANGS,
  check,
  firstScreen,
  normalizeText,
  scaleBarRows,
  settle,
  startE2E,
  waitForData,
  toggleEuroSwitch,
  euroSwitchChecked,
  valueSwitch,
  type ScaleBarRow,
  delayRequests,
  assertCoinPiles,
  coinPilesShape,
  receiptLines,
  assertReceiptBars,
  type ReceiptLine
} from "./harness.ts";

// Le barrette del non pagato (gruppo A): ogni categoria in proporzione al non pagato intero,
// la riga «Altre … insieme» senza barretta.
function assertUnpaidBars(lines: readonly ReceiptLine[], values: readonly number[], whole: number, what: string): void {
  assert.equal(lines.length, values.length + 1, `${what}: righe`);
  values.forEach((value, index) => {
    const expected = (value / whole) * 100;
    const bar = lines[index]?.bar ?? -1;
    assert.ok(Math.abs(bar - expected) <= 1.5, `${what}: barretta ${String(index + 1)} al ${bar.toFixed(1)}%, attesa al ${expected.toFixed(1)}%`);
  });
  const rest = lines[values.length]?.bar ?? -1;
  assert.equal(rest, 0, `${what}: la riga delle altre categorie ha una barretta`);
}
import { E2EError, PROJECT_ROOT } from "./services.ts";
import {
  isAnalysesSnapshot,
  isDebtSnapshot,
  isInflationSnapshot,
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
const inflation = await readSnapshot("inflation", isInflationSnapshot);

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

// Apre l'unico «Dettagli, metodo e fonte» di una scheda leggera (D38), se non è già aperto.
async function openCardDetails(page: Page, card: Locator): Promise<void> {
  const details = card.locator("details.card-details").first();
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) {
    await details.locator("> summary").click();
    await settle(page);
  }
}

// ─── /previsto-e-speso ───────────────────────────────────────────────────────────────────────
// Su «Il dato parla da sé» (CLAUDE.md): l'apertura con la risposta, poi cinque domande che si seguono,
// ognuna con la sua forma, e la striscia «Il bilancio in 4 domande». Frasi, cifre e disegni sono già nell'HTML
// (scripts/build-leads.ts da src/site/execution-model.ts); il grafico della seconda domanda e le tabelle
// li scrive src/site/execution-page.ts. Le cifre attese si ricalcolano qui dallo snapshot, non dal modello.

const PES_PATH = "/previsto-e-speso";
const SPENDING_EXCLUDED = "61";
const REVENUE_EXCLUDED = "4";

const latestExecution = must(analyses.budgetExecution.at(-1), "analyses.budgetExecution");
const latestRevenue = must(
  analyses.revenueCollection.find(row => row.year === latestExecution.year),
  "revenueCollection dell'ultimo anno"
);
const spendingCategories = latestExecution.categories.filter(item => item.code !== SPENDING_EXCLUDED);
const sumOf = (field: "initial" | "definitive" | "paidCompetence" | "paidResiduals"): number => spendingCategories.reduce((sum, item) => sum + item[field], 0);
const INITIAL = sumOf("initial");
const AUTHORISED = sumOf("definitive");
const PAID = sumOf("paidCompetence");
const PES_HEIGHT = FIRST_SCREEN.height;

// «941,6» come lo scrive il sito, senza unità (le righe delle barre e la frase d'apertura).
function bn(euro: number, lang: "it" | "en" = "it"): string {
  return num(euro / 1e9, 1, lang);
}

// Una quota su 100 come barra intera (src/site/scale-bars.ts): la parte piena è la quota con un decimale,
// come la cifra stampata, e il tratteggio quello che manca a 100 su quella cifra.
function shareParts(perHundred: number): { readonly fill: number; readonly rest: number } {
  const fill = Math.min(100, Math.max(0, Math.round(perHundred * 10) / 10));
  return { fill, rest: Math.round((100 - fill) * 10) / 10 };
}

// La barra misurata nella pagina è lunga quanto la quota: entro mezzo punto, perché il browser arrotonda
// al pixel.
function assertShareBar(row: ScaleBarRow | undefined, perHundred: number, what: string): void {
  const bar = must(row, what);
  const parts = shareParts(perHundred);
  assert.ok(Math.abs(bar.fill - parts.fill) <= 0.5, `${what}: parte piena ${String(bar.fill)}%, attesa ${String(parts.fill)}%`);
  assert.ok(Math.abs(bar.rest - parts.rest) <= 0.5, `${what}: tratteggio ${String(bar.rest)}%, atteso ${String(parts.rest)}%`);
}

const PAID_SHARE = (PAID / AUTHORISED) * 100;

check(run, "PES-01", "l'h1 è «Quanto è stato pagato dell’autorizzato?», la domanda del menu", async ({ open }) => {
  const page = await open(PES_PATH);
  assert.equal((await firstScreen(page)).h1, "Quanto è stato pagato dell’autorizzato?");
});

check(run, "PES-16", "la frase in grassetto dice quanti euro sono stati pagati entro l’anno ogni 100 autorizzati", async ({ open }) => {
  const page = await open(PES_PATH);
  const answer = page.locator("#execution-answer");
  assert.equal(await answer.evaluate(element => element.tagName), "B", "la frase è in grassetto");
  assert.equal(
    await textOf(answer),
    `Nel ${String(latestExecution.year)}, su 100 euro che lo Stato era autorizzato a spendere, ne ha pagati ${num(PAID_SHARE, 1)} entro l’anno.`
  );
});

check(run, "PES-03", "subito dopo la frase: «autorizzato» spiegato come previsione definitiva, con il collegamento al vocabolario", async ({ open }) => {
  const page = await open(PES_PATH);
  const source = page.locator("#previsto .home-source");
  assert.match(await textOf(source), /«Autorizzato» è il tetto di spesa a fine anno, non una spesa fatta/);
  assert.equal(await source.locator('a[href="/vocabolario#previsione-definitiva"]').count(), 1);
  // Che il non pagato non sia per forza un risparmio lo dice la riga accanto al tratteggio della prima domanda.
  assert.match(await textOf(page.locator("#pagato .scale-bar-aside")), /^Non per forza un risparmio/);
  assert.equal(await page.locator('#pagato a[href="#categorie"]').count(), 1);
});

for (const lang of ["it", "en"] as const) {
  check(run, "PES-04", `a 390×844 (${lang}) si vedono titolo, frase e la cifra della prima domanda, e nessun comando`, async ({ open }) => {
    const page = await open(PES_PATH, { lang });
    const screen = await firstScreen(page);
    assert.ok(screen.h1InFirstScreen, "titolo nella prima schermata");
    assert.ok(screen.answerInFirstScreen, "frase nella prima schermata");
    assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
    const figure = page.locator('#pagato [data-lead="exec-paid-value"]');
    const bottom = await bottomOf(figure);
    assert.ok(bottom <= PES_HEIGHT, `la cifra della prima domanda finisce a ${String(bottom)} px`);
  });
}

check(run, "PES-17", "sei domande che si seguono, poi la striscia del bilancio; nessuna scheda scura né «Rivalutato a oggi»", async ({ open }) => {
  const page = await open(PES_PATH);
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), [
    "Domanda 1 di 6",
    "Domanda 2 di 6",
    "Domanda 3 di 6",
    "Domanda 4 di 6",
    "Domanda 5 di 6",
    "Domanda 6 di 6"
  ]);
  assert.deepEqual(await page.locator("main .question-thread h2").allInnerTexts(), [
    "E quello che non è stato pagato?",
    "E le spese rimaste dagli anni prima?",
    "E negli altri anni, quanto è stato pagato entro l’anno?",
    "E le entrate: sono arrivate come previsto?",
    "E imposta per imposta?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0);
  assert.equal(await page.locator("main [data-value-mode], main .euro-switch").count(), 0);
  assert.equal(await page.locator("nav.budget-path").count(), 1);
});

check(
  run,
  "PES-18",
  "domanda 1: una barra di 100 euro autorizzati e sotto quella del pagato entro l’anno, tratteggiato il non pagato, in euro ogni 100 e in miliardi",
  async ({ open }) => {
    const page = await open(PES_PATH);
    const card = page.locator("#pagato");
    assert.equal(await textOf(card.locator('[data-lead="exec-paid-value"]')), `${num(PAID_SHARE, 1)}${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="exec-paid-authorised"]')), `${bn(AUTHORISED)}${NBSP}mld${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="exec-paid-paid"]')), `${bn(PAID)}${NBSP}mld${NBSP}€`);
    assert.equal(await card.locator(".unit-block, .playground-answer").count(), 0, "nessun riquadro di quadratini, la cifra sta sulla barra");
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => bar.name),
      ["Autorizzati, il tetto di spesa", "Pagati entro l’anno"]
    );
    assertShareBar(bars[0], 100, "autorizzato");
    assertShareBar(bars[1], PAID_SHARE, "pagato");
    // Quello che manca a 100 è scritto sotto il tratteggio, sulla cifra stampata, con i miliardi che vale.
    assert.equal(
      await textOf(card.locator('[data-lead="exec-paid-rest"]')),
      `${num(shareParts(PAID_SHARE).rest, 1)}${NBSP}€ non pagati entro l’anno: ${bn(Math.round(AUTHORISED / 1e8) * 1e8 - Math.round(PAID / 1e8) * 1e8)}${NBSP}mld${NBSP}€`
    );
    assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(normalizeText), ["0", "50", `100${NBSP}€`]);
    await openCardDetails(page, card);
    const details = await textOf(card.locator("details.card-details"));
    assert.match(details, /non è automaticamente un risparmio/);
    assert.ok(details.includes(billions(INITIAL)), "il bilancio iniziale è nei dettagli");
  }
);

check(
  run,
  "PES-25",
  "domanda 3: i pagamenti dell’anno per le spese dell’anno e per quelle degli anni prima, senza dividerli per il non pagato",
  async ({ open }) => {
    const page = await open(PES_PATH);
    const card = page.locator("#dopo");
    const later = `${bn(sumOf("paidResiduals"))}${NBSP}mld${NBSP}€`;
    assert.equal(await textOf(card.locator('[data-lead="exec-later-value"]')), later);
    assert.equal(await textOf(card.locator('[data-lead="exec-later"]')), later);
    assert.equal(await textOf(card.locator('[data-lead="exec-later-own"]')), `${bn(PAID)}${NBSP}mld${NBSP}€`);
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => bar.name),
      [`Per spese del ${String(latestExecution.year)}`, "In più, per spese degli anni precedenti"]
    );
    assert.match(await textOf(card.locator(".scale-bar-aside")), /quanti se ne pagheranno si vedrà nei prossimi rendiconti/);
    await openCardDetails(page, card);
    await waitForData(page);
    assert.equal(await card.locator('[data-execution-table="later"] tbody tr').count(), analyses.budgetExecution.length);
    assert.doesNotMatch(await textOf(card), /%/, "nessuna quota: i residui pagati possono venire da più anni");
  }
);

check(run, "PES-19", "domanda 4: una linea, gli euro pagati ogni 100 autorizzati, e nella tabella tutti gli anni dello snapshot", async ({ open }) => {
  const page = await open(PES_PATH);
  await waitForData(page);
  const panel = page.locator("#storia .chart-panel");
  await panel.locator("details.card-details > summary").click();
  await settle(page);
  const rows = await panel.locator(".card-table tbody tr").count();
  assert.equal(rows, analyses.budgetExecution.length);
  const first = must(analyses.budgetExecution[0], "primo rendiconto");
  const shares = analyses.budgetExecution.map(row => {
    const final = row.categories.filter(item => item.code !== SPENDING_EXCLUDED);
    return (final.reduce((sum, item) => sum + item.paidCompetence, 0) / final.reduce((sum, item) => sum + item.definitive, 0)) * 100;
  });
  assert.equal(await textOf(page.locator('[data-lead="exec-history-value"]')), `Fra ${num(Math.min(...shares), 1)} e ${num(Math.max(...shares), 1)}${NBSP}€`);
  assert.equal(
    await textOf(page.locator('[data-lead="exec-history-label"]')),
    `Il minimo e il massimo dal ${String(first.year)} al ${String(latestExecution.year)}, ogni 100 euro autorizzati`
  );
  // La scheda ha due «details»: quello della tabella, dentro il pannello, e il suo, figlio diretto.
  await page.locator("#storia > article > details.card-details > summary").click();
  await settle(page);
  assert.match(await textOf(page.locator('[data-lead="exec-history-range"]')), /calcolo del portale/);
});

check(
  run,
  "PES-20",
  "domanda 2: il non pagato entro l’anno per categoria in uno scontrino in euro ogni 100 autorizzati, la più grande in primario, le più piccole sommate in una riga che si apre; la tabella le ha tutte",
  async ({ open }) => {
    const page = await open(PES_PATH);
    const rows = spendingCategories
      .map(item => ({ code: item.code, unpaid: item.definitive - item.paidCompetence }))
      .sort((a, b) => b.unpaid - a.unpaid || a.code.localeCompare(b.code, "en", { numeric: true }));
    const card = page.locator("#categorie");
    const perHundred = (euro: number): number => (euro / AUTHORISED) * 100;
    const tenths = (value: number): number => Math.round(value * 10);
    const named = rows.slice(0, 5);
    const others = rows.slice(5);
    // Il totale è quello che manca a 100 nella prima domanda, sulla cifra stampata lì (100 − 89,6 = 10,4).
    const total = shareParts(PAID_SHARE).rest;
    assert.equal(await textOf(card.locator('[data-lead="exec-unpaid-total"]')), `${num(total, 1)}${NBSP}€`);
    assert.ok((await textOf(page.locator('[data-lead="exec-paid-rest"]'))).startsWith(`${num(total, 1)}${NBSP}€ non pagati entro l’anno: `));
    // Sotto il totale i miliardi, gli stessi scritti sotto il tratteggio della prima domanda.
    const unpaidBillions = must((await textOf(page.locator('[data-lead="exec-paid-rest"]'))).split(": ")[1], "miliardi");
    assert.equal(await textOf(card.locator('[data-lead="exec-unpaid-total-amount"]')), unpaidBillions);
    // Ogni riga è il suo non pagato ogni 100 autorizzati, al decimo; «Altre categorie» è quello che resta
    // del totale scritto tolte le altre cifre scritte: la somma torna, e il resto dista dal valore pieno
    // al più un quarto di euro.
    const printed = named.map(row => tenths(perHundred(row.unpaid)));
    const rest = (tenths(total) - printed.reduce((sum, value) => sum + value, 0)) / 10;
    const full = others.reduce((sum, row) => sum + row.unpaid, 0);
    assert.ok(Math.abs(rest - perHundred(full)) <= 0.25, `il resto ${num(rest, 1)} dista troppo da ${num(perHundred(full), 2)}`);
    const lines = await receiptLines(card.locator(".receipt"));
    assert.deepEqual(
      lines.map(line => line.figure),
      [...printed.map(value => num(value / 10, 1)), num(rest, 1)]
    );
    assert.deepEqual(
      lines.map(line => line.answer),
      [true, false, false, false, false, false],
      "una sola riga in primario, la prima"
    );
    const last = must(lines.at(-1), "ultima riga");
    assert.equal(last.name, `Altre ${String(others.length)} categorie insieme`);
    assert.ok(last.rest, "la riga che somma le altre è segnata");
    assertUnpaidBars(
      lines,
      named.map(row => row.unpaid),
      AUTHORISED - PAID,
      "PES-20"
    );
    const largest = must(rows[0], "categoria più grande");
    assert.equal(await textOf(card.locator('[data-lead="exec-unpaid-value"]')), `${num(perHundred(largest.unpaid), 1)}${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="exec-unpaid-note"]')), normalizeText(`non pagati entro l’anno, ogni 100${NBSP}euro autorizzati.`));
    assert.equal(await textOf(card.locator(".receipt-foot")), "Pagati dopo, o spese mai fatte");
    // La riga che somma le altre si apre: una riga per categoria, nella stessa misura, con due decimali.
    await card.locator(".receipt-more > summary").click();
    assert.deepEqual(
      (await card.locator(".receipt-more li > b").allInnerTexts()).map(normalizeText),
      others.map(row => num(perHundred(row.unpaid), 2))
    );
    await openCardDetails(page, card);
    await waitForData(page);
    const over = spendingCategories.filter(item => item.paidCompetence > item.definitive).length;
    const details = await textOf(card.locator("details.card-details"));
    assert.match(details, /Non è un risparmio/);
    assert.match(details, /euro ogni 100 autorizzati/);
    if (over === 0) assert.match(details, /nessuna delle \d+ categorie ha pagato più della sua autorizzazione definitiva/);
    assert.equal(await card.locator('[data-execution-table="categories"] tbody tr').count(), spendingCategories.length);
  }
);

check(
  run,
  "PES-21",
  "domanda 5: una barra di 100 euro previsti dei titoli I, II e III, piena la parte riscossa e tratteggiata quella che manca; titoli e accertato nei dettagli",
  async ({ open }) => {
    const page = await open(PES_PATH);
    const titles = latestRevenue.categories.filter(item => item.code !== REVENUE_EXCLUDED);
    const card = page.locator("#entrate");
    const collected = titles.reduce((sum, item) => sum + item.collected, 0);
    const forecast = titles.reduce((sum, item) => sum + item.definitive, 0);
    const share = (collected / forecast) * 100;
    assert.equal(await textOf(card.locator('[data-lead="exec-rev-value"]')), `${num(share, 1)}${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="exec-rev-forecast"]')), `${bn(forecast)}${NBSP}mld${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="exec-rev-collected"]')), `${bn(collected)}${NBSP}mld${NBSP}€`);
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => bar.name),
      ["Entrate previste", "Riscosse"],
      "la base nuova, 100 euro di entrate previste, ha il suo nome sulla barra"
    );
    assertShareBar(bars[0], 100, "previsto");
    assertShareBar(bars[1], share, "riscosso");
    assert.ok((await textOf(card.locator('[data-lead="exec-rev-rest"]'))).startsWith(`${num(shareParts(share).rest, 1)}${NBSP}€ in meno del previsto: `));
    await openCardDetails(page, card);
    await waitForData(page);
    assert.match(await textOf(card.locator('[data-lead="exec-rev-assessed"]')), /^Accertato nel \d{4}: /);
    assert.equal(await card.locator('[data-execution-table="titles"] tbody tr').count(), titles.length);
  }
);

check(
  run,
  "PES-22",
  "domanda 6: le due imposte con il riscosso più alto, ognuna con la sua barra di 100 euro previsti e il tratteggio di quello che manca; tutte le tipologie nella tabella, che tornano al Titolo I",
  async ({ open }) => {
    const page = await open(PES_PATH);
    const types = latestRevenue.taxTypes
      .filter(item => item.definitive > 0)
      .map(item => ({ label: item.label, collected: item.collected, share: (item.collected / item.definitive) * 100 }));
    const shown = [...types]
      .sort((a, b) => b.collected - a.collected)
      .slice(0, 2)
      .sort((a, b) => a.share - b.share);
    assert.deepEqual(shown.map(item => item.label).sort(), ["Imposta sul reddito delle persone fisiche", "Imposta sul valore aggiunto"]);
    const card = page.locator("#imposte");
    const bars = await scaleBarRows(card);
    assert.equal(bars.length, shown.length);
    assert.deepEqual(
      bars.map(bar => bar.value),
      shown.map(item => `${num(item.share, 1)} su 100 previsti`)
    );
    // Le due barre non sembrano uguali: ognuna è lunga quanto la sua quota, e sotto il tratteggio c'è scritto
    // quanto manca a 100.
    for (const [index, item] of shown.entries()) {
      assertShareBar(bars[index], item.share, item.label);
      assert.equal(must(bars[index], "barra").note, `${num(shareParts(item.share).rest, 1)}${NBSP}€ in meno del previsto`);
    }
    assert.ok(must(bars[0], "prima barra").fill < must(bars[1], "seconda barra").fill, "la quota più bassa per prima, e più corta");
    assert.equal(await card.locator(".playground-answer").count(), 0, "la quota sta sulla barra, senza ripeterla in grande");
    assert.equal(await textOf(card.locator('[data-lead="exec-tax-key"]')), `${String(latestRevenue.year)}, le 2 imposte che rendono di più.`);
    await openCardDetails(page, card);
    await waitForData(page);
    assert.equal(await card.locator('[data-execution-table="taxTypes"] tbody tr').count(), latestRevenue.taxTypes.length);
    const title = must(
      latestRevenue.categories.find(item => item.code === "1"),
      "Titolo I"
    );
    const reconcile = await textOf(card.locator('[data-lead="exec-tax-reconcile"]'));
    assert.ok(reconcile.includes(Math.round(title.definitive).toLocaleString("it-IT", GROUPED)), reconcile);
  }
);

check(run, "PES-11", "i CSV originali delle domande si aprono in una scheda nuova sulla pubblicazione BDAP dell'anno letto", async ({ open }) => {
  const page = await open(PES_PATH);
  await waitForData(page);
  const links = page.locator("main a[data-execution-source]");
  assert.equal(await links.count(), 6);
  for (const link of await links.all()) {
    assert.equal(await link.getAttribute("target"), "_blank");
    assert.match(must(await link.getAttribute("href"), "href"), /^https:\/\/bdap-opendata\.rgs\.mef\.gov\.it\//);
  }
});

check(
  run,
  "PES-12",
  "«previsione definitiva», «impegno», «pagato», «accertato», «riscosso» e «versato» portano al vocabolario, e la parola esiste",
  async ({ open }) => {
    const page = await open(PES_PATH);
    const hrefs = await page.locator("main a.term-link").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
    const words = ["previsione-definitiva", "impegno", "pagato", "accertato", "riscosso", "versato"];
    for (const word of words) assert.ok(hrefs.includes(`/vocabolario#${word}`), `manca il collegamento a #${word}`);
    const glossary = await open("/vocabolario");
    for (const word of words) assert.equal(await glossary.locator(`[id="${word}"]`).count(), 1, `nel vocabolario non c'è #${word}`);
  }
);

check(run, "PES-23", "un link della pagina di prima porta alla domanda giusta e l'indirizzo si riscrive", async ({ open }) => {
  for (const [path, id] of [
    [`${PES_PATH}#spese-finali`, "pagato"],
    [`${PES_PATH}#entrate-finali`, "entrate"],
    [`${PES_PATH}?ambito=entrate&anno=2024`, "entrate"],
    [`${PES_PATH}?voce=9`, "categorie"]
  ] as const) {
    const page = await open(path, { width: 1280, height: HEIGHTS[1280] });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${path}: i parametri di prima si tolgono`);
    assert.equal(url.hash, `#${id}`, path);
  }
});

check(run, "PES-13", "mai «ha speso» o «ha incassato» detti dell'autorizzato o del previsto", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(PES_PATH, { lang });
    const text = await pageText(page);
    // «Not money spent» è la distinzione richiesta, non un'affermazione di spesa effettiva.
    if (lang === "en") assert.match(await textOf(page.locator(".home-source")), /not money spent/);
    const claims = text.replace(/\bnot money spent\b/g, "");
    assert.doesNotMatch(claims, /\bha speso\b|\bha incassato\b|\bhas spent\b|\bhas collected\b|\bspent\b/i, `testo ${lang}`);
    assert.doesNotMatch(text, BROKEN_WORDS, `testo ${lang}`);
  }
});

check(run, "PES-14", "il non pagato compare una volta sola nella scheda della seconda domanda", async ({ open }) => {
  const page = await open(PES_PATH);
  const card = page.locator("#categorie");
  const unspent = await textOf(card.locator('[data-lead="exec-unpaid-total"]'));
  const figure = must(must(/^([\d.,]+)\s€$/.exec(unspent), "non pagato")[1], "importo");
  const times = (await textOf(card)).split(figure).length - 1;
  assert.equal(times, 1, `${figure} compare ${String(times)} volte nella scheda`);
});

check(run, "PES-24", "scarti mai chiamati risparmio, spreco o evasione se non per dire che non lo sono", async ({ open }) => {
  const page = await open(PES_PATH);
  const sentences = (await pageText(page)).split(/(?<=[.:;])\s+/).filter(sentence => /risparmi|spreco|evasion/i.test(sentence));
  for (const sentence of sentences) assert.match(sentence, /\bnon\b/i, sentence);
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

check(run, "DEB-02", "la prima frase dice l'importo e il debito ogni 100 euro prodotti dell'ultimo anno, come pubblicati", async ({ open }) => {
  const page = await open(DEB_PATH);
  const expected = `A fine ${LATEST_DEBT.year} il debito pubblico italiano è ${num(LATEST_DEBT.euro / 1e9, 1)} miliardi di euro: ${num(LATEST_DEBT.gdpShare, 1)} euro ogni 100 euro che il paese produce in un anno (il PIL).`;
  const sentence = (await textOf(page.locator("#debito-intro-answer"))).replaceAll(NBSP, " ");
  assert.ok(sentence.startsWith(expected), sentence);
  // La seconda frase nomina l'UE per esteso con la sua cifra, la stessa del punto vuoto del disegno.
  const eu = await textOf(page.locator('#quanto-debito [data-lead="debt-ratio-eu-value"]'));
  assert.match(
    sentence.slice(expected.length),
    new RegExp(`^ Nell’Unione europea \\(UE\\) ${String(figureOf(eu)).replace(".", ",")} euro(, dato che può ancora cambiare|, una stima)?\\.$`)
  );
});

check(run, "DEB-30", "sotto la risposta il debito dell'ultimo mese, con la fonte, nel primo schermo del telefono", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 390, height: HEIGHTS[390] });
  const line = page.locator('[data-lead="debt-latest"]');
  assert.match(
    (await textOf(line)).replaceAll(NBSP, " "),
    /^A fine [a-z]+ \d{4} era [\d.]+,\d miliardi di euro: è l’ultimo dato mensile della Banca d’Italia\.$/
  );
  const box = must(await line.boundingBox(), "la riga dell'ultimo mese");
  assert.ok(box.y + box.height <= FIRST_SCREEN.height, "la riga sta nel primo schermo");
});

check(run, "DEB-03", "la frase dice il PIL in parole comuni; «prodotto interno lordo» sta nei dettagli della prima scheda", async ({ open }) => {
  const page = await open(DEB_PATH);
  assert.match((await textOf(page.locator("#debito-intro-answer"))).replaceAll(NBSP, " "), /ogni 100 euro che il paese produce in un anno \(il PIL\)/);
  await page.locator("#quanto-debito details.card-details > summary").click();
  assert.match(await textOf(page.locator("#quanto-debito .card-details-body")), /PIL \(prodotto interno lordo/);
});

check(run, "DEB-04", "a 390 px il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 390, height: HEIGHTS[390] });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Quanto debito abbiamo e chi lo possiede?");
  const sentence = must(await page.locator(".phone-answer").boundingBox(), "la frase");
  assert.ok(sentence.y + sentence.height <= FIRST_SCREEN.height, "la frase sta nel primo schermo");
  const controlsBefore = await page.evaluate(() => {
    const sentenceNode = document.querySelector(".phone-answer");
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
  "in ordine: le cinque domande, «Altre domande sul debito» chiuso, il confronto europeo, poi le altre domande del gruppo",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const order = [
      "#quanto-debito",
      "#chi-lo-detiene",
      "#interessi",
      "#tanto",
      "#sempre-cosi",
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
    // La prima domanda è il titolo della pagina: la sua scheda non lo ripete.
    assert.equal(await page.locator("#quanto-debito > h2").count(), 0, "la prima scheda non ripete la domanda del titolo");
    const questions = await page.locator("main .thread-step > h2").evaluateAll(list => list.map(node => node.textContent.trim()));
    assert.deepEqual(questions, [
      "Chi detiene il debito?",
      "Quanto costano gli interessi?",
      "È tanto, rispetto a sanità e istruzione?",
      "Il debito è sempre stato così?"
    ]);
    const steps = await page.locator("main .thread-question").evaluateAll(list => list.map(node => node.textContent.trim()));
    assert.deepEqual(steps, ["Domanda 1 di 5", "Domanda 2 di 5", "Domanda 3 di 5", "Domanda 4 di 5", "Domanda 5 di 5"]);
    const more = page.locator("#debt-more");
    assert.equal(await more.evaluate(details => details instanceof HTMLDetailsElement && details.open), false, "«Altre domande sul debito» parte chiuso");
    assert.equal(await textOf(more.locator("> summary")), "Altre domande sul debito");
    assert.equal(await page.locator("main .analysis-card-dark").count(), 1, "una scheda scura sola");
  }
);

check(
  run,
  "DEB-06",
  "domanda 1: il debito ogni 100 euro prodotti, Italia e UE come due barre sulla stessa scala da zero, la distanza un pezzo della barra dell'Italia e scritta a parole, una linea a 100 (un anno di PIL)",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#quanto-debito");
    const euros = (value: number): string => `${num(value, 1)}${NBSP}€`;
    // Sopra le barre che cosa misurano e di chi è il debito; la cifra dell'Italia sta nella frase
    // d'apertura e sulla sua barra, non una terza volta nella scheda (revisione del 14 dicembre 2026).
    assert.equal(
      await textOf(card.locator('[data-lead="debt-stock-key"]')),
      `Debito di tutti gli enti pubblici ogni 100\u00a0€ di PIL, fine ${LATEST_DEBT.year}.`
    );
    assert.equal(await card.locator(".playground-answer").count(), 0, "la cifra non si ripete nella scheda");
    assert.equal(await textOf(card.locator('[data-lead="debt-ratio-it-value"]')), euros(LATEST_DEBT.gdpShare));
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => bar.name),
      ["Italia", "UE"]
    );
    assert.equal(await card.locator(".bar-row, .dot-strip").count(), 0, "né le barre di prima né i due punti");
    const italy = figureOf(await textOf(card.locator('[data-lead="debt-ratio-it-value"]')));
    const eu = figureOf(await textOf(card.locator('[data-lead="debt-ratio-eu-value"]')));
    assert.equal(italy, LATEST_DEBT.gdpShare, "la barra dell'Italia è la quota pubblicata dell'anno dello stock");
    // La distanza è scritta a parole sotto il suo pezzo di barra: dalle due cifre mostrate.
    const gap = Math.round((italy - eu) * 10) / 10;
    assert.equal(
      await textOf(card.locator('[data-lead="debt-ratio-gap-value"]')),
      gap === 0 ? "" : `${num(Math.abs(gap), 1)}${NBSP}€ in ${gap > 0 ? "più" : "meno"} dell’UE`
    );
    const ticks = (await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(text => figureOf(normalizeText(text)));
    const limit = must(ticks.at(-1), "il limite della scala");
    assert.equal(ticks[0], 0, "la scala parte da zero");
    assert.ok(limit >= italy && limit >= eu, `la scala (${String(limit)}) contiene le due barre`);
    // Le lunghezze: la barra dell'UE è il suo valore; quella dell'Italia è la parte in comune più la
    // distanza, piena quando l'Italia è sopra e tratteggiata (a completare fino all'UE) quando è sotto.
    const [italyBar, euBar] = [must(bars[0], "barra dell'Italia"), must(bars[1], "barra dell'UE")];
    const share = (value: number): number => (value / limit) * 100;
    assert.ok(Math.abs(euBar.fill - share(eu)) <= 0.5, `la barra dell'UE: ${String(euBar.fill)}%`);
    assert.ok(Math.abs(italyBar.fill - share(Math.min(italy, eu))) <= 0.5, `la parte in comune: ${String(italyBar.fill)}%`);
    assert.ok(Math.abs(italyBar.gap - share(Math.abs(italy - eu))) <= 0.5, `la distanza: ${String(italyBar.gap)}%`);
    assert.equal(
      (await card.locator(".scale-bars").getAttribute("class")) ?? "",
      italy < eu ? "scale-bars is-pair is-below has-marks" : "scale-bars is-pair has-marks"
    );
    // Il riferimento a 100 è una tacca della scala, al suo posto; sulle barre resta la sola linea dell'UE.
    assert.ok(ticks.includes(100), `la tacca a 100 sulla scala: ${ticks.join(", ")}`);
    assert.equal(await card.locator(".scale-bar-mark").count(), 0, "nessuna seconda linea sulle barre");
    const scale = must(await card.locator(".dot-strip-scale .bar-scale").boundingBox(), "scala");
    const tick = await card.locator(".bar-scale-mark").evaluate(node => node.getBoundingClientRect().right);
    assert.ok(Math.abs(tick - (scale.x + (100 / limit) * scale.width)) <= 2, `la tacca a 100 al suo posto: ${String(tick)}`);
    assert.ok(italyBar.answer && !euBar.answer, "solo l'Italia in primario");
    assert.equal(await card.locator(".card-callout").count(), 0, "nessuna avvertenza sotto il disegno");
  }
);

check(
  run,
  "DEB-07",
  "domanda 5: la scheda scura dice la quota del primo e dell'ultimo anno, il salto più grande sta sul grafico, uno solo",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#sempre-cosi .analysis-card-dark");
    assert.equal(await textOf(card.locator('[data-lead="debt-history-value"]')), `Da ${num(FIRST_DEBT.gdpShare, 1)} a ${num(LATEST_DEBT.gdpShare, 1)}${NBSP}€`);
    const label = await textOf(card.locator('[data-lead="debt-history-label"]'));
    assert.ok(label.includes(String(FIRST_DEBT.year)) && label.includes(String(LATEST_DEBT.year)), label);
    const chart = card.locator("#debt-history-ratio");
    await chart.scrollIntoViewIfNeeded();
    await chart.locator(":is(svg, canvas)").first().waitFor({ state: "attached" });
    assert.equal(await card.locator(".stage-echart").count(), 1, "un grafico solo: la quota, non gli euro");
    const steps = debt.stock.slice(1).map((row, at) => ({ year: row.year, change: row.gdpShare - must(debt.stock[at], "anno prima").gdpShare }));
    const largest = steps.reduce((best, step) => (Math.abs(step.change) > Math.abs(best.change) ? step : best));
    const aria = (await chart.getAttribute("aria-label")) ?? "";
    assert.ok(aria.includes(`dal ${largest.year - 1} al ${largest.year}`), `il salto più grande è del ${largest.year}: ${aria}`);
    assert.doesNotMatch(await textOf(card), /covid|pandemia|crisi|guerra|perché|a causa/i, "cifre senza cause");
    // Il debito in euro di ogni anno resta a un tocco, nei dettagli.
    await card.locator(":scope > details.card-details > summary").click();
    const table = await textOf(card.locator('[data-debt-table="stock"]'));
    assert.ok(
      table.includes(num(LATEST_DEBT.euro / 1e9, 1)) && table.includes(num(FIRST_DEBT.euro / 1e9, 1)),
      "la tabella ha gli euro del primo e dell'ultimo anno"
    );
  }
);

check(run, "DEB-10", "domanda 5: la tabella dei valori di ogni grafico ha tutti gli anni dello snapshot, con gli stessi valori", async ({ open }) => {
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

check(
  run,
  "DEB-28",
  "domanda 2 sul telefono: le sei pile diventano file di monete coricate, tutte dalla stessa linea a sinistra, lunghe quanto le loro monete",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 390, height: 844, reducedMotion: "reduce" });
    const card = page.locator("#chi-lo-detiene");
    await card.locator(".coin-stacks").scrollIntoViewIfNeeded();
    assert.equal(await card.locator(".coin-pile:visible").count(), 0, "sul telefono nessuna pila su due righe");
    const rolls = await card.locator(".coin-roll").evaluateAll(nodes =>
      nodes.map(node => {
        const box = node.getBoundingClientRect();
        return { left: box.left, width: box.width };
      })
    );
    const total = must(
      debt.compositionTotals.find(row => row.year === LATEST_HOLDERS.year),
      "totale ufficiale dei detentori"
    ).euro;
    const sorted = [...HOLDER_KEYS].sort((left, right) => LATEST_HOLDERS[right] - LATEST_HOLDERS[left]);
    assert.equal(rolls.length, sorted.length, "una fila per gruppo");
    const first = must(rolls[0], "prima fila");
    const coinWidth = first.width / ((LATEST_HOLDERS[must(sorted[0], "gruppo più grande")] / total) * 100);
    rolls.forEach((roll, index) => {
      assert.ok(Math.abs(roll.left - first.left) <= 0.5, `fila ${String(index + 1)}: stessa linea di partenza`);
      const coins = (LATEST_HOLDERS[must(sorted[index], "gruppo")] / total) * 100;
      assert.ok(Math.abs(roll.width - coins * coinWidth) <= 1, `fila ${String(index + 1)}: ${String(roll.width)} px per ${String(coins)} monete`);
    });
    const card390 = await card.evaluate(node => node.getBoundingClientRect().right);
    assert.ok(Math.max(...rolls.map(roll => roll.left + roll.width)) <= card390, "la fila più lunga sta nella scheda");
  }
);

check(
  run,
  "DEB-12",
  "domanda 2: sei pile di monete, 100 in tutto, ognuna alta quanto la parte del gruppo; nei dettagli le sei righe con gli importi, che si aprono",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#chi-lo-detiene");
    const total = must(
      debt.compositionTotals.find(row => row.year === LATEST_HOLDERS.year),
      "totale ufficiale dei detentori"
    ).euro;
    const sorted = [...HOLDER_KEYS].sort((left, right) => LATEST_HOLDERS[right] - LATEST_HOLDERS[left]);
    const top = must(sorted[0], "gruppo più grande");
    const coins = (key: (typeof HOLDER_KEYS)[number]): string => `${num((LATEST_HOLDERS[key] / total) * 100, 1)}${NBSP}€`;
    assert.equal(await textOf(card.locator('[data-lead="debt-holders-value"]')), coins(top));
    assert.ok(
      (await textOf(card.locator('[data-lead="debt-holders-note"]'))).startsWith(
        `ogni 100${NBSP}euro di debito. Calcolo di questo sito sugli importi Eurostat.`
      )
    );
    // Le cifre dicono già gli euro ogni 100: nessuna riga sulla moneta, nessun secondo totale (sta nei dettagli).
    assert.equal(await card.locator(".unit-key").count(), 0, "nessuna riga che spiega la moneta");
    assert.equal(await card.locator(".treemap").count(), 0, "nessun riquadro a fasce");
    // Le pile: una per gruppo, dalla più grande, la prima in primario, alta quante monete ha.
    const piles = await coinPilesShape(card.locator(".coin-stacks"));
    const published = sorted.reduce((sum, key) => sum + LATEST_HOLDERS[key], 0);
    assertCoinPiles(
      piles,
      sorted.map(key => (LATEST_HOLDERS[key] / Math.max(total, published)) * 100),
      "DEB-12"
    );
    assert.deepEqual(
      piles.map(pile => normalizeText(pile.figure)),
      sorted.map(key => coins(key)),
      "sopra ogni pila le sue monete: gli euro ogni 100 di debito"
    );
    assert.ok(
      piles.every(pile => normalizeText(pile.name).length > 0),
      "sotto ogni pila il nome del gruppo"
    );
    assert.equal(await card.locator(".bar-row:visible").count(), 0, "nessuna barra in vista: le righe stanno nei dettagli");
    // Nei dettagli: il totale e le sei righe con quota e importo, che si aprono.
    await card.locator(":scope > article > details.card-details > summary, :scope details.card-details > summary").first().click();
    const figures = await card.locator(".bar-row-figure").evaluateAll(list => list.map(node => node.textContent.trim()));
    assert.equal(figures.length, 7);
    assert.equal(figures[0], billions(total));
    await assertComposition(
      card.locator(".bar-rows"),
      total,
      sorted.map(key => LATEST_HOLDERS[key])
    );
    sorted.forEach((key, at) => {
      assert.equal(figures[at + 1], `${percent((LATEST_HOLDERS[key] / total) * 100)} · ${billions(LATEST_HOLDERS[key])}`, key);
    });
    const row = card.locator("details.bar-row-more").first();
    await row.locator("> summary").click();
    assert.equal(await row.evaluate(details => details instanceof HTMLDetailsElement && details.open), true, "la riga si apre");
    assert.ok((await textOf(row.locator(".bar-row-official"))).length > 20, "la riga aperta dice chi ci sta dentro");
  }
);

check(
  run,
  "DEB-13",
  "domanda 3: gli interessi di tutta la PA (Eurostat) in un grafico; nei dettagli, separati, quelli autorizzati dallo Stato, mai sottratti",
  async ({ open }) => {
    const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#interessi");
    assert.equal(await textOf(card.locator('[data-lead="debt-interest-value"]')), billions(LATEST_INTEREST.euro));
    // Gli interessi sono il costo di un anno, il debito quello accumulato: la nota li mette accanto.
    const stockAtYear = must(
      debt.stock.find(row => row.year === LATEST_INTEREST.year),
      "debito dello stesso anno"
    );
    assert.equal(
      await textOf(card.locator('[data-lead="debt-interest-note"]')),
      `Sul debito di Stato, Regioni, Comuni e altri enti pubblici. Il debito accumulato negli anni, a fine ${LATEST_INTEREST.year}: ${billions(stockAtYear.euro)}.`
    );
    const chart = card.locator("#debt-interest-pa");
    await chart.scrollIntoViewIfNeeded();
    await chart.locator(":is(svg, canvas)").first().waitFor({ state: "attached" });
    assert.equal(await card.locator(".stage-echart").count(), 1, "un grafico solo");
    // Un'interruzione di serie segnalata da Eurostat non si disegna: la dice una frase nei dettagli.
    const breaks = debt.interest.filter(row => row.flags?.["euro"] === "b").map(row => row.year);
    await card.locator(":scope article > details.card-details > summary").click();
    if (breaks.length > 0) assert.ok((await textOf(card.locator('[data-lead="debt-interest-break"]'))).includes(breaks.join(", ")));
    const note = await textOf(card.locator('[data-lead="debt-interest-state"]'));
    assert.ok(note.includes(billions(LATEST_STATE_INTEREST.actual.interestSpending)), note);
    assert.match(note, /^Un altro perimetro: /);
    assert.match(note, /non un pagamento/);
    assert.match(note, /non si sottraggono/);
    const difference = billions(LATEST_STATE_INTEREST.actual.interestSpending - LATEST_INTEREST.euro);
    assert.ok(!(await pageText(page)).includes(difference), `nessuna differenza fra le due cifre (${difference})`);
  }
);

check(run, "DEB-29", "domanda 4: gli interessi accanto a sanità e istruzione, stesso anno e stessi enti, tre barre sulla stessa scala", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 390, height: 844, reducedMotion: "reduce" });
  const card = page.locator("#tanto");
  const label = await textOf(card.locator('[data-lead="italy-cost-scope"]'));
  const year = Number(must(/\d{4}/.exec(label), "l'anno nell'etichetta")[0]);
  const interest = must(
    debt.interest.find(row => row.year === year),
    "gli interessi di quell'anno"
  ).euro;
  assert.equal(await textOf(card.locator('[data-lead="italy-cost-value"]')), `${num(interest / 1e9, 1)}${NBSP}miliardi${NBSP}€`);
  const why = await textOf(card.locator('[data-lead="italy-cost-year"]'));
  assert.equal(why.includes(String(year)), year < LATEST_INTEREST.year, `l'anno diverso è detto solo quando c'è: ${why}`);
  const bars = await card.locator(".scale-bar").evaluateAll(nodes =>
    nodes.map(node => ({
      figure: node.querySelector(".scale-bar-value")?.textContent ?? "",
      width: node.querySelector(".scale-bar-fill")?.getBoundingClientRect().width ?? 0,
      answer: node.classList.contains("is-answer")
    }))
  );
  assert.equal(bars.length, 3);
  assert.deepEqual(
    bars.map(bar => bar.answer),
    [false, false, true],
    "solo gli interessi in primario"
  );
  const perUnit = bars.map(bar => bar.width / figureOf(normalizeText(bar.figure)));
  const first = must(perUnit[0], "prima barra");
  for (const unit of perUnit) assert.ok(Math.abs(unit - first) / first <= 0.01, "lunghezze sulla stessa scala da zero");
});

check(run, "DEB-14", "aperto «Altre domande sul debito»: la forma dalla più grande, la durata in ordine di durata", async ({ open }) => {
  const page = await open(DEB_PATH, { width: 1280, height: HEIGHTS[1280] });
  await page.locator("#debt-more > summary").click();
  await settle(page);
  assert.match(await textOf(page.locator("#debt-instruments h3")), /^In che forma è il debito\?/);
  assert.match(await textOf(page.locator("#debt-maturity h3")), /^Con quale durata è emesso il debito\?/);
  assert.equal(await page.locator("#debt-instruments .bar-row").count(), 4);
  const instruments = must(debt.instruments.at(-1), "strumenti");
  const maturity = must(debt.maturity.at(-1), "durate");
  const totalFor = (year: number): number =>
    must(
      debt.compositionTotals.find(row => row.year === year),
      "totale composizione"
    ).euro;
  await assertComposition(
    page.locator("#debt-instruments .bar-rows"),
    totalFor(instruments.year),
    [instruments.securities, instruments.loans, instruments.currencyDeposits].sort((a, b) => b - a)
  );
  await assertComposition(page.locator("#debt-maturity .bar-rows"), totalFor(maturity.year), [
    maturity.upTo1,
    maturity.y1to5,
    maturity.y5to10,
    maturity.y10to30,
    maturity.over30
  ]);
  assert.deepEqual(await rowNames(page.locator("#debt-maturity")), [
    "Totale per durata all’emissione",
    "Fino a 1 anno",
    "1-5 anni",
    "5-10 anni",
    "10-30 anni",
    "Oltre 30 anni"
  ]);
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
  // scrollY è arrotondato al pixel dal browser: un bordo a 4204,65625 arriva a −0,34375.
  // Confrontiamo coordinate alla stessa precisione, senza cambiare la posizione attesa.
  const top = await page.locator("#debt-maturity").evaluate(element => Math.round(element.getBoundingClientRect().top));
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

check(run, "DEB-23", "la prima frase apre con l'importo e il debito ogni 100 euro prodotti, mai con un rapporto o una differenza", async ({ open }) => {
  const page = await open(DEB_PATH);
  const sentence = await textOf(page.locator("#debito-intro-answer"));
  assert.match(
    sentence,
    /^A fine \d{4} il debito pubblico italiano è [\d.]+,\d\smiliardi di euro: [\d.]+,\d\seuro ogni 100\seuro che il paese produce in un anno \(il PIL\)\. Nell’Unione europea \(UE\) [\d.]+,\d\seuro[^.]*\.$/
  );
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

const HOME_LEAD = `Nel ${HOME_ROW.year} lo Stato ha autorizzato ${billions(HOME_SPENDING)} di spese e prevede ${billions(HOME_REVENUE)} di entrate: ${billions(HOME_GAP)} restano da finanziare con nuovi prestiti.`;

check(run, "HOME-01", "l'h1 «Come siamo messi?» si vede, sotto la frase con le tre cifre e la riga della fonte", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const h1 = page.locator("main h1");
  assert.equal(await textOf(h1), "Come siamo messi?");
  assert.equal(await h1.isVisible(), true);
  assert.equal(await textOf(page.locator(".home-lead")), normalizeText(HOME_LEAD));
  assert.match(await textOf(page.locator(".home-source")), /^MEF, rendiconto \d{4}: previsioni definitive, non pagamenti\. Non è il deficit/);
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

// Le cifre scritte in un disegno della home, in euro ogni 100 del totale con un decimale: ognuna è la
// sua parte, tranne la somma delle voci più piccole (restIndex), che è quello che resta di 100 tolte le
// altre cifre scritte, così chi somma torna a 100. Il resto dista dalla parte piena al più un quarto di euro.
function printedPerHundred(values: readonly number[], total: number, restIndex: number): readonly string[] {
  const tenths = values.map(value => Math.round((value / total) * 1000));
  const others = tenths.reduce((sum, value, index) => (index === restIndex ? sum : sum + value), 0);
  const rest = (1000 - others) / 10;
  const full = (must(values[restIndex], "la somma") / total) * 100;
  assert.ok(Math.abs(rest - full) <= 0.25, `il resto scritto ${num(rest, 1)} dista troppo da ${num(full, 2)}`);
  return tenths.map((value, index) => num(index === restIndex ? rest : value / 10, 1));
}

const HOME_SHARE = (HOME_REVENUE / HOME_SPENDING) * 100;

check(
  run,
  "HOME-46",
  "a 390×844 la prima schermata ha h1, frase, «Domanda 1 di 5» e la cifra; la barra di 100 euro di spese e sotto quella delle entrate, tratteggiato quello che resta da finanziare",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const screen = await firstScreen(page);
    assert.ok(screen.h1InFirstScreen && screen.answerInFirstScreen, "titolo e frase nella prima schermata");
    const card = page.locator("#da-finanziare");
    assert.equal(await textOf(card.locator(".thread-question")), "Domanda 1 di 5");
    assert.equal(
      await textOf(page.locator('[data-lead="home-phone-context"]')),
      `Da finanziare con nuovi prestiti, nel bilancio dello Stato ${HOME_ROW.year}.`
    );
    assert.equal(await textOf(page.locator('[data-lead="home-phone-value"]')), normalizeText(billions(HOME_GAP)));
    const value = card.locator('[data-lead="home-gap-value"]');
    const figure = must(await value.boundingBox(), "la cifra della risposta");
    assert.ok(figure.y + figure.height <= HOME_PHONE.height, `la cifra finisce a ${Math.round(figure.y + figure.height)} px`);
    assert.equal(await textOf(value), `${num(HOME_SHARE, 1)}${NBSP}€`);
    assert.equal(await card.locator(".playground-answer").count(), 0, "la cifra sta sulla barra delle entrate, non ripetuta sopra il disegno");
    const bars = await scaleBarRows(card);
    assert.deepEqual(
      bars.map(bar => bar.name),
      ["Spese autorizzate", "Entrate previste"]
    );
    assertShareBar(bars[0], 100, "spese");
    assertShareBar(bars[1], HOME_SHARE, "entrate su spese");
    assert.equal(await textOf(card.locator('[data-lead="home-cover-rest"]')), `${num(shareParts(HOME_SHARE).rest, 1)}${NBSP}€ da prendere in prestito`);
    assert.equal(await textOf(card.locator('[data-lead="home-cover-spending"]')), `${bn(HOME_SPENDING)}${NBSP}mld${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="home-cover-revenue"]')), `${bn(HOME_REVENUE)}${NBSP}mld${NBSP}€`);
    // Il rimando alle altre pagine del percorso viene dopo l’ultima domanda, non dentro la prima.
    assert.equal(await card.locator("[data-budget-continue]").count(), 0);
    await openCardDetails(page, card);
    const detail = await textOf(card.locator('[data-lead="home-cover-detail"]'));
    for (const amount of [HOME_SPENDING, HOME_REVENUE, HOME_GAP]) assert.ok(detail.includes(normalizeText(billions(amount))), detail);
    assert.match(detail, /calcolo del portale/);
    assert.match(await textOf(card.locator("details.card-details")), /Non è il deficit di cui parlano i giornali/);
  }
);

check(run, "HOME-47", "le domande da 2 a 5 seguono nell'ordine, e la 2 e la 3 riprendono la cifra della risposta prima", async ({ open }) => {
  const page = await open("/", HOME_DESKTOP);
  const counters = (await page.locator("main .thread-question").allTextContents()).map(normalizeText);
  assert.deepEqual(counters, ["Domanda 1 di 5", "Domanda 2 di 5", "Domanda 3 di 5", "Domanda 4 di 5", "Domanda 5 di 5"]);
  assert.equal(await textOf(page.locator("#dove-vanno-title")), `E dove vanno i ${num(HOME_SPENDING / 1e9, 1)}${NBSP}miliardi?`);
  assert.equal(await textOf(page.locator("#da-dove-arrivano-title")), `E da dove arrivano i ${num(HOME_REVENUE / 1e9, 1)}${NBSP}miliardi?`);
  assert.equal(await textOf(page.locator("#sempre-cosi-title")), "È sempre stato così?");
  assert.equal(await textOf(page.locator("#debito-in-tutto-title")), "E quanto debito abbiamo in tutto?");
});

check(
  run,
  "HOME-56",
  "«E quanto debito abbiamo in tutto?»: il debito a fine anno e, sotto, Italia e UE ogni 100 euro di PIL sulla stessa scala, con le cifre dello snapshot e senza scaricarlo",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const card = page.locator("#debito-in-tutto");
    assert.equal(await textOf(card.locator('[data-lead="debt-phone-value"]')), normalizeText(billions(LATEST_DEBT.euro)));
    assert.equal(await textOf(card.locator('[data-lead="debt-ratio-it-value"]')), `${num(LATEST_DEBT.gdpShare, 1)}${NBSP}€`);
    const italy = figureOf(await textOf(card.locator('[data-lead="debt-ratio-it-value"]')));
    const union = figureOf(await textOf(card.locator('[data-lead="debt-ratio-eu-value"]')));
    assert.equal(figureOf(await textOf(card.locator('[data-lead="debt-ratio-gap-value"]'))), Number(Math.abs(italy - union).toFixed(1)));
    assert.match(await textOf(card.locator('[data-lead="debt-stock-key"]')), /^Debito di tutti gli enti pubblici/);
    await openCardDetails(page, card);
    assert.match(await textOf(card.locator(".card-details-body")), /sommate, non danno l’aumento del debito/);
  }
);

check(
  run,
  "HOME-48",
  "«E dove vanno»: uno scontrino in euro ogni 100 autorizzati, la missione più grande in primario, otto righe e una che somma le altre e si apre; la tabella dei dettagli ha le otto più grandi col nome del rendiconto",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const card = page.locator("#dove-vanno");
    const named = HOME_MISSIONS.slice(0, 8);
    const others = HOME_MISSIONS.slice(8).reduce((sum, value) => sum + value, 0);
    const figures = printedPerHundred([...named, others], HOME_SPENDING, 8);
    const lines = await receiptLines(card.locator(".receipt"));
    assert.deepEqual(
      lines.map(line => line.figure),
      figures,
      "le otto missioni più grandi nell'ordine e il resto, che somma a 100"
    );
    assert.deepEqual(
      lines.map(line => line.answer),
      [true, false, false, false, false, false, false, false, false],
      "una sola riga in primario, la prima"
    );
    const last = must(lines.at(-1), "ultima riga");
    assert.equal(last.name, `Altri ${String(HOME_MISSIONS.length - 8)} capitoli insieme`);
    assert.ok(last.rest, "la riga che somma gli altri capitoli è segnata");
    assertReceiptBars(lines.slice(0, -1), named, "HOME-48");
    assert.equal(last.bar, 0, "la riga che somma gli altri capitoli non ha barretta");
    assert.deepEqual(
      await card.locator(".receipt-amount").allInnerTexts(),
      [...named, others].map(value => normalizeText(`${bn(value)}${NBSP}mld${NBSP}€`)).map(text => text.replaceAll(" ", NBSP)),
      "accanto a ogni riga l'importo in miliardi"
    );
    assert.equal(await textOf(card.locator('[data-lead="home-receipt-total"]')), `100,0${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="home-receipt-foot"]')), normalizeText(`In tutto ${bn(HOME_SPENDING)}${NBSP}miliardi di euro`));
    const first = must(HOME_MISSIONS[0], "prima missione");
    assert.equal(await textOf(card.locator('[data-lead="home-missions-value"]')), `${must(figures[0], "prima cifra")}${NBSP}€`);
    assert.equal(await textOf(card.locator('[data-lead="home-missions-note"]')), "ogni 100 euro di spese autorizzate.");
    assert.equal(await textOf(card.locator('[data-lead="home-line-1-amount"]')), normalizeText(`${bn(first)}${NBSP}mld${NBSP}€`));
    // La riga che somma gli altri capitoli si apre: uno per riga, nella stessa misura, euro ogni 100.
    await card.locator(".receipt-more > summary").click();
    assert.equal(await card.locator(".receipt-more li").count(), HOME_MISSIONS.length - 8);
    assert.deepEqual(
      (await card.locator(".receipt-more li > b").allInnerTexts()).map(normalizeText),
      HOME_MISSIONS.slice(8).map(value => ((value / HOME_SPENDING) * 100 >= 0.05 ? num((value / HOME_SPENDING) * 100, 1) : `meno di ${num(0.1, 1)}`))
    );
    await openCardDetails(page, card);
    const rows = card.locator(".card-table tbody tr");
    const top = HOME_MISSIONS.slice(0, 8);
    const remainder = HOME_SPENDING - top.reduce((sum, value) => sum + value, 0);
    assert.deepEqual(
      (await rows.locator("td").allInnerTexts()).map(figureOf),
      [...top, remainder, HOME_SPENDING].map(value => Number((value / 1e9).toFixed(1))),
      "otto missioni dalla più grande, il resto e il totale ufficiale"
    );
    for (const official of await rows.locator("th small").allInnerTexts()) assert.match(normalizeText(official), /^Nel rendiconto: «[^»]+»\./);
    assert.equal(await rows.locator("th small").count(), 8, "ogni missione ha il nome del rendiconto");
    assert.match(await textOf(card.locator('[data-lead="home-missions-rest"]')), /calcolo del portale\.$/);
  }
);

check(
  run,
  "HOME-49",
  "«E da dove arrivano»: quattro pile di monete, 100 in tutto, con l'IRPEF in primario, l'IVA, le altre imposte sommate e le altre entrate; la tabella chiude sui totali ufficiali",
  async ({ open }) => {
    const page = await open("/", HOME_PHONE);
    const card = page.locator("#da-dove-arrivano");
    const selectedCodes = ["irpef", "iva", "ires", "sostitutive-redditi", "accise-energia"];
    const taxes = stateTaxes(HOME_ROW)
      .filter(row => selectedCodes.includes(row.code))
      .map(row => row.value)
      .sort((a, b) => b - a);
    const [first, second] = [must(taxes[0], "prima imposta"), must(taxes[1], "seconda imposta")];
    const otherRevenue = HOME_REVENUE - HOME_ROW.actual.taxRevenue;
    const restOfTaxes = HOME_ROW.actual.taxRevenue - first - second;
    const parts = [first, second, restOfTaxes, otherRevenue];
    const figures = printedPerHundred(parts, HOME_REVENUE, 2);
    const piles = await coinPilesShape(card.locator(".coin-stacks"));
    assertCoinPiles(
      piles,
      parts.map(value => (value / HOME_REVENUE) * 100),
      "HOME-49"
    );
    assert.deepEqual(
      piles.map(pile => normalizeText(pile.figure)),
      figures.map(figure => normalizeText(`${figure}${NBSP}€`)),
      "sopra ogni pila i suoi euro ogni 100 di entrate; le quattro cifre fanno 100"
    );
    assert.match(must(piles[0], "prima pila").name, /^IRPEF/);
    assert.match(must(piles[1], "seconda pila").name, /^IVA/);
    assert.deepEqual(
      piles.slice(2).map(pile => normalizeText(pile.name)),
      ["Altre imposte: utili, energia…", "Multe, dividendi e altro"]
    );
    assert.equal(await textOf(card.locator('[data-lead="home-taxes-value"]')), `${must(figures[0], "prima cifra")}${NBSP}€`);
    assert.match(await textOf(card.locator('[data-lead="home-taxes-note"]')), new RegExp(`Sono ${bn(first)}\\smiliardi di euro\\.$`));
    await openCardDetails(page, card);
    const otherTaxes = HOME_ROW.actual.taxRevenue - taxes.reduce((sum, value) => sum + value, 0);
    assert.deepEqual(
      (await card.locator(".card-table tbody tr td").allInnerTexts()).map(figureOf),
      [...taxes, otherTaxes, otherRevenue, HOME_REVENUE].map(value => Number((value / 1e9).toFixed(1))),
      "cinque imposte, le altre imposte, le altre entrate e il totale ufficiale"
    );
    assert.match(
      await textOf(card.locator('[data-lead="home-taxes-rest"]')),
      /«Altre imposte» somma tutte le imposte tranne le due con il loro nome: calcolo del portale\./
    );
  }
);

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
  const head = `Fino al ${must(points[index - 1], "anno prima").year} fra ${whole(Math.min(...before))} e ${whole(Math.max(...before))}${NBSP}mld${NBSP}€ l’anno;`;
  const tail = after.length ? `dal ${pivot.year} mai meno di ${whole(Math.min(...after))}.` : `nel ${pivot.year} ${num(pivot.value / 1e9, 1)}.`;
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
    const caption = card.locator("[data-home-history-caption]");
    assert.equal(await textOf(answer), normalizeText(HOME_HISTORY));
    const chart = card.locator("#home-history-chart");
    await chart.scrollIntoViewIfNeeded();
    await chart.locator("svg").first().waitFor({ state: "attached" });
    const label = await chart.getAttribute("aria-label");
    // La didascalia sta in cima ai dettagli della scheda, non sotto il disegno.
    await card.locator(".card-details > summary").click();
    await settle(page);
    assert.match(await textOf(caption), /Grafico e frase in cima in euro dell’anno, come pubblicati/);
    assert.doesNotMatch(await textOf(card), /covid|pandemia|crisi|guerra|crollo|perché|a causa/i, "cifre senza cause");
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "true", "«Rivalutato a oggi» scelto");
    assert.equal(await textOf(answer), normalizeText(HOME_HISTORY), "la frase resta quella come pubblicata");
    assert.notEqual(await chart.getAttribute("aria-label"), label, "il grafico è ridisegnato");
    assert.match(await textOf(caption), /Grafico in euro del \d{4}, rivalutazione del portale con l’indice ISTAT/);
    assert.match(await textOf(caption), /La frase in cima resta in euro dell’anno/);
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await chart.getAttribute("aria-label"), label, "il grafico torna ai valori pubblicati");
    assert.match(await textOf(caption), /Grafico e frase in cima in euro dell’anno, come pubblicati/);
  }
);

for (const lang of ["it", "en"] as const) {
  check(
    run,
    "DEB-14",
    `debito (${lang}): forma e durata dichiarano i dati provvisori; il confronto con l’istruzione usa solo il rendiconto dello Stato`,
    async ({ open }) => {
      const page = await open(DEB_PATH, { width: 390, lang });
      await page.locator("#debt-more > summary").click();
      for (const [field, id] of [
        ["instruments", "debt-instruments"],
        ["maturity", "debt-maturity"]
      ] as const) {
        const row = must(debt[field].at(-1), field);
        const caption = await textOf(page.locator(`[data-lead="${id}-caption"]`));
        assert.ok(caption.includes(String(row.year)));
        if (Object.values(row.flags ?? {}).includes("p")) assert.match(caption, lang === "it" ? /provvisori/ : /Provisional/);
      }
      const row = must(stateAccount.series.at(-1), "rendiconto");
      const items = Object.values(row.deepDetails.currentSpending).flat().concat(Object.values(row.deepDetails.capitalSpending).flat());
      const sum = (code: string): number => items.filter(item => item.code === code).reduce((total, item) => total + item.value, 0);
      const comparison = page.locator("#debt-education");
      const answer = await textOf(comparison.locator('[data-lead="debt-education-answer"]'));
      for (const amount of [row.actual.interestSpending, sum("022") + sum("023"), sum("022"), sum("023")])
        assert.ok(answer.includes(normalizeText(billions(amount, lang))), answer);
      assert.ok(answer.includes(String(row.year)));
      assert.match(answer, /Istruzione scolastica.*022.*Istruzione universitaria e formazione post-universitaria.*023/);
      assert.match(
        await textOf(comparison.locator(".card-caption")),
        lang === "it" ? /Sono somme autorizzate, non pagamenti/ : /authorised amounts, not payments/
      );
      assert.equal(await comparison.locator("a[download]").getAttribute("href"), "/data/state-account.json");
    }
  );

  check(run, "HOME-50", `home (${lang}): la didascalia segue le cifre della tabella in euro nominali e rivalutati`, async ({ open }) => {
    const page = await open("/", { width: 1280, lang });
    const card = page.locator("#sempre-cosi");
    const answer = await textOf(card.locator('[data-lead="home-history-answer"]'));
    const intro = await textOf(page.locator(".home-lead"));
    await card.locator(".card-details > summary").click();
    const row = must(
      stateAccount.series.find(item => item.year === 2019),
      "conto 2019"
    );
    const gap = row.actual.finalSpending - row.actual.finalRevenue;
    const value = card
      .locator(".card-table tbody tr")
      .filter({ has: page.getByRole("rowheader", { name: "2019", exact: true }) })
      .locator("td");
    const caption = card.locator("[data-home-history-caption]");
    assert.equal(await textOf(value), normalizeText(billions(gap, lang)));
    const publishedCaption = await textOf(caption);
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    const factor = must(inflation.index[String(inflation.latestYear)], "indice base") / must(inflation.index["2019"], "indice 2019");
    assert.equal(await textOf(value), normalizeText(billions(gap * factor, lang)), "la tabella mostra l'importo rivalutato");
    assert.match(await textOf(caption), new RegExp(String(inflation.latestYear)));
    assert.match(await textOf(caption), lang === "it" ? /rivalutazione del portale con l’indice ISTAT/ : /revalued by the portal with the ISTAT price index/);
    assert.equal(await textOf(card.locator('[data-lead="home-history-answer"]')), answer);
    assert.equal(await textOf(page.locator(".home-lead")), intro);
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await textOf(value), normalizeText(billions(gap, lang)));
    assert.equal(await textOf(caption), publishedCaption);
  });

  check(
    run,
    "SITO-75",
    `debito (${lang}): confronto condiviso con ancora e libreria ritardata, poi ricarica; solo i parametri legacy vengono rimossi`,
    async ({ open }) => {
      const path = "/debito-pubblico?da.debt-history-ratio=2019&a.debt-history-ratio=2025#sempre-cosi";
      const page = await open(path, {
        width: 1280,
        lang,
        prepare: target => delayRequests(target, url => url.pathname.endsWith("/echarts.min.js"), 1200)
      });
      const chart = page.locator("#debt-history-ratio");
      await chart.scrollIntoViewIfNeeded();
      await chart.locator("svg").first().waitFor({ state: "attached" });
      const panel = page.locator("#sempre-cosi .chart-panel").first().locator(".timeline-compare");
      for (const reload of [false, true]) {
        if (reload) {
          await page.reload();
          await chart.scrollIntoViewIfNeeded();
          await chart.locator("svg").first().waitFor({ state: "attached" });
        }
        await panel.waitFor({ state: "visible" });
        assert.match(await textOf(panel), /^2019 → 2025/);
        assert.equal(new URL(page.url()).searchParams.get("da.debt-history-ratio"), "2019");
        assert.equal(new URL(page.url()).searchParams.get("a.debt-history-ratio"), "2025");
      }
      const legacy = await open("/debito-pubblico?scene=stock&anno=2019&voce=loans&da.debt-history-ratio=2019&a.debt-history-ratio=2025&keep=1", {
        width: 1280,
        lang
      });
      await legacy.waitForFunction(() => window.location.hash === "#quanto-debito");
      const url = new URL(legacy.url());
      assert.equal(url.searchParams.get("keep"), "1");
      assert.equal(url.searchParams.get("da.debt-history-ratio"), "2019");
      assert.equal(url.searchParams.get("a.debt-history-ratio"), "2025");
      for (const key of ["scene", "anno", "voce"]) assert.equal(url.searchParams.has(key), false);
    }
  );
}

for (const lang of LANGS) {
  check(run, "HOME-50", `sul telefono la nota del salto e l'anno scelto si leggono separatamente (${lang})`, async ({ open }) => {
    const page = await open("/", { ...HOME_PHONE, lang, width: 320 });
    const labels = page.locator("#home-history-chart svg text");
    const note = await labels
      .filter({ hasText: /^\d{4}:/ })
      .first()
      .boundingBox();
    const year = await labels
      .filter({ hasText: /^\d{4} ·/ })
      .first()
      .boundingBox();
    assert.ok(note && year);
    assert.ok(note.x + note.width + 4 <= year.x || note.y + note.height + 4 <= year.y || year.y + year.height + 4 <= note.y);
  });
}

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

check(
  run,
  "HOME-51",
  "senza JavaScript frase, cifre, la barra della prima domanda, le barrette dello scontrino e le altezze delle pile sono già nell'HTML",
  async ({ open }) => {
    const page = await open("/", { javaScript: false });
    assert.equal(await textOf(page.locator(".home-lead")), normalizeText(HOME_LEAD));
    const labels = await page
      .locator(".receipt-name:visible, .receipt-line > b:visible, .coin-name:visible, .coin-count:visible, .scale-bar-note")
      .allInnerTexts();
    assert.doesNotMatch(labels.join(" "), /n\.d\.|n\/a|\((?:p|e|d|b)\)|\b(?:OLD|SRV|AOLD|DIS|ERLM|ERRC|PART|D51B_C2|P1_NCH_AW100|[pP][1-9]0)\b|S80\/S20/);
    assert.equal(await textOf(page.locator('[data-lead="home-gap-value"]')), `${num(HOME_SHARE, 1)}${NBSP}€`);
    assertShareBar((await scaleBarRows(page.locator("#da-finanziare")))[1], HOME_SHARE, "la barra già scritta nell'HTML");
    const bars = await page.locator(".receipt [data-lead-width]").evaluateAll(lines => lines.map(line => line.getAttribute("style") ?? ""));
    assert.equal(bars.length, 8, "lo scontrino delle spese: le otto righe con la barretta; quella che somma le altre non ne ha");
    assert.ok(
      bars.every(style => /^width:\d+(?:\.\d)?%$/.test(style) && style !== "width:0%"),
      `barrette scritte: ${bars.join(", ")}`
    );
    const heights = await page.locator(".coin-stacks [data-lead-height]").evaluateAll(piles => piles.map(pile => pile.getAttribute("style") ?? ""));
    assert.equal(heights.length, 4, "quattro pile per le entrate");
    assert.ok(
      heights.every(style => /^height:calc\(\d+(?:\.\d+)? \* var\(--coin\)\)$/.test(style) && !style.startsWith("height:calc(0 ")),
      `altezze scritte: ${heights.join(", ")}`
    );
    assert.equal(await textOf(page.locator('[data-lead="home-line-1-value"]')), num((must(HOME_MISSIONS[0], "prima missione") / HOME_SPENDING) * 100, 1));
    assert.equal(await page.locator("#dove-vanno .card-table tbody tr").count(), 10, "la tabella delle missioni è nell'HTML");
    assert.equal(await page.locator("#da-dove-arrivano .card-table tbody tr").count(), 8, "la tabella delle entrate è nell'HTML");
    assert.deepEqual(
      await page.locator("main [data-reveal]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-reveal"))),
      ["", "", "", ""],
      "senza JavaScript nessun disegno aspetta nascosto"
    );
  }
);

check(run, "HOME-52", "i disegni sotto il primo schermo entrano una volta; con «riduci movimento» nessun disegno aspetta né si muove", async ({ open }) => {
  const page = await open("/", HOME_PHONE);
  const box = page.locator("#dove-vanno .receipt");
  await page.locator('#dove-vanno .receipt[data-reveal="pending"]').waitFor({ state: "attached" });
  const before = await page.locator("#dove-vanno").evaluate(node => node.getBoundingClientRect().height);
  await box.scrollIntoViewIfNeeded();
  await page.locator('#dove-vanno .receipt[data-reveal="in"]').waitFor();
  await settle(page);
  assert.equal(await page.locator("#dove-vanno").evaluate(node => node.getBoundingClientRect().height), before, "entrando, la scheda non cambia altezza");
  const calm = await open("/", { ...HOME_PHONE, reducedMotion: "reduce" });
  assert.deepEqual(
    await calm.locator("main [data-reveal]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-reveal"))),
    ["", "", "", ""],
    "con «riduci movimento» nessun disegno aspetta"
  );
  const moving = await calm
    .locator("main :is(.receipt-bar, .coin-pile, .scale-bar-fill, .scale-bar-rest)")
    .evaluateAll(nodes => nodes.map(node => `${getComputedStyle(node).animationName} ${getComputedStyle(node).clipPath}`));
  assert.ok(moving.length > 0);
  assert.deepEqual([...new Set(moving)], ["none none"]);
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
