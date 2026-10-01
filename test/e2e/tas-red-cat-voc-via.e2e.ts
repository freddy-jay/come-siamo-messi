// I controlli di docs/comportamento-atteso.md per cinque pagine: /le-mie-tasse (TAS), /redditi (RED),
// /catalogo (CAT), /vocabolario (VOC) e /viaggio-di-un-euro (VIA). Ogni test porta il codice del
// controllo. I numeri attesi si ricalcolano dagli snapshot di public/data/ (letti qui, con le guardie
// di src/site/types.ts) e dai calcoli puri del sito (irpef.ts, income-model.ts, budget-totals.ts), mai
// copiati a mano: la sincronizzazione della #34 e quelle future li cambiano.
//
// Quello che un browser non può verificare sta in fondo al file, in un commento, e nel rapporto.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page, Request } from "playwright";
import { revenueCollectionTotals } from "../../src/site/budget-totals.ts";
import { must } from "../../src/site/errors.ts";
import { compareIncome, locateIncome, nationalComparison } from "../../src/site/income-model.ts";
import type { CountBounds } from "../../src/site/income-model.ts";
import { estimateIrpef } from "../../src/site/irpef.ts";
import { STATE_THEMES } from "../../src/site/leads.ts";
import {
  isAnalysesSnapshot,
  isCatalogSnapshot,
  isEuroJourneySnapshot,
  isIncomeSnapshot,
  isInflationSnapshot,
  isStateAccountSnapshot,
  isWealthSnapshot,
  type StateAccountRow
} from "../../src/site/types.ts";
import {
  SITE_PAGES,
  blockSnapshot,
  check,
  consoleErrors,
  firstScreen,
  horizontalOverflow,
  normalizeText,
  openAllDetails,
  routeSnapshot,
  scrollToTop,
  settle,
  startE2E,
  toConfirm,
  type Lang,
  type Theme
} from "./harness.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";

const run = await startE2E();

// ─── Aiuti comuni ────────────────────────────────────────────────────────────────────────────

const MINUS = "−";
const THEMES_BOTH: readonly Theme[] = ["light", "dark"];
const LANGS_BOTH: readonly Lang[] = ["it", "en"];

async function readSnapshot<T>(name: string, guard: (value: unknown) => value is T): Promise<T> {
  const parsed: unknown = JSON.parse(await readFile(join(PROJECT_ROOT, "public", "data", `${name}.json`), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

const stateAccount = await readSnapshot("state-account", isStateAccountSnapshot);
const catalog = await readSnapshot("catalog", isCatalogSnapshot);
const income = await readSnapshot("income", isIncomeSnapshot);
const inflation = await readSnapshot("inflation", isInflationSnapshot);
const wealth = await readSnapshot("wealth", isWealthSnapshot);
const analyses = await readSnapshot("analyses", isAnalysesSnapshot);
const euroJourney = await readSnapshot("euro-journey", isEuroJourneySnapshot);

// «7.100 €» → 7100, «−3,6%» → -3.6. Solo il formato italiano.
function italianNumber(text: string): number {
  const cleaned = text
    .replaceAll(MINUS, "-")
    .replace(/[^\d,.-]/g, "")
    .replaceAll(".", "")
    .replace(",", ".");
  const value = Number(cleaned);
  if (cleaned === "" || !Number.isFinite(value)) throw new E2EError(`«${text}» non è un numero scritto all'italiana`);
  return value;
}

// Tutti i numeri di un testo italiano, nell'ordine: «da 12,5 a 40%» → [12.5, 40].
function numbersIn(text: string): number[] {
  return [...text.matchAll(/\d[\d.]*(?:,\d+)?/g)].map(match => italianNumber(match[0]));
}

const oneDecimal = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const integerFormat = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

// Spazi indivisibili ridotti a spazi: per confrontare un testo della pagina con uno costruito qui.
function plain(text: string): string {
  return normalizeText(text.replaceAll(" ", " "));
}

async function textOf(page: Page, selector: string): Promise<string> {
  return plain(await page.locator(selector).first().innerText());
}

async function isShown(locator: Locator): Promise<boolean> {
  return locator.evaluate(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = must(await locator.boundingBox(), `riquadro di ${locator.toString()}`);
  // boundingBox è relativo alla finestra: la pagina è già in cima quando serve la prima schermata.
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height, width: box.width, height: box.height };
}

// Il colore calcolato di un elemento, e quello di una variabile del foglio di stile (la stessa
// risoluzione che fa il browser: var(--primary) dà rgb(…), non il valore scritto nel CSS).
async function colorOf(locator: Locator): Promise<string> {
  return locator.evaluate(element => getComputedStyle(element).color);
}

async function backgroundOf(locator: Locator): Promise<string> {
  return locator.evaluate(element => getComputedStyle(element).backgroundColor);
}

async function themeColor(page: Page, variable: "--primary" | "--ink"): Promise<string> {
  return page.evaluate(name => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, variable);
}

async function scrollY(page: Page): Promise<number> {
  return page.evaluate(() => window.scrollY);
}

// Aspetta che l'indirizzo abbia l'ancora e che lo scorrimento morbido del foglio di stile finisca.
async function settleScroll(page: Page): Promise<void> {
  let last = -1;
  for (let round = 0; round < 40; round += 1) {
    const now = await scrollY(page);
    if (now === last) break;
    last = now;
    await page.waitForTimeout(100);
  }
  await settle(page);
}

// Preme il riassunto di un <details> e aspetta che l'evento toggle sia arrivato: la pagina ricorda
// da lì se il lettore l'ha aperto, e un lettore vero non scrive nel campo accanto un millisecondo dopo.
async function toggleSummary(details: Locator): Promise<boolean> {
  await details.locator("summary").first().click();
  await details.page().waitForTimeout(150);
  await settle(details.page());
  return details.evaluate(element => element instanceof HTMLDetailsElement && element.open);
}

// ═══ /le-mie-tasse (TAS) ═════════════════════════════════════════════════════════════════════

const TAX = "/le-mie-tasse";
const EXAMPLE_INCOME = 30_000;

interface ReceiptRow {
  readonly code: string;
  readonly label: string;
  readonly euros: number;
  readonly share: number;
  readonly expanded: boolean;
}

// Le righe dello scontrino con i testi presi da textContent: quelle dentro il dettaglio chiuso
// «Altre N righe» hanno innerText vuoto.
async function receiptRows(page: Page): Promise<readonly ReceiptRow[]> {
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll("#tax-receipt [data-mission]")].map(button => ({
      code: button.getAttribute("data-mission") ?? "",
      label: button.querySelector("span")?.textContent.trim() ?? "",
      euros: button.querySelector("b")?.textContent ?? "",
      share: button.querySelector("small")?.textContent ?? "",
      expanded: button.getAttribute("aria-expanded") === "true"
    }))
  );
  return rows.map(row => ({ ...row, euros: italianNumber(row.euros), share: italianNumber(row.share) }));
}

async function receiptTotal(page: Page): Promise<number> {
  return italianNumber(await textOf(page, "#tax-receipt header b"));
}

async function setIncome(page: Page, value: number | string): Promise<void> {
  await page.locator("#tax-income").fill(String(value));
  await page.waitForTimeout(150);
  await settle(page);
}

// Le missioni del rendiconto come le compone il sito (app/budget.ts, stateMissions): somma per
// codice e nome sui due gruppi di spesa, le sole positive, dalla più grande.
function missionTotals(row: StateAccountRow): { readonly code: string; readonly value: number }[] {
  const totals = new Map<string, { code: string; value: number }>();
  for (const group of [row.deepDetails.currentSpending, row.deepDetails.capitalSpending]) {
    for (const items of Object.values(group)) {
      for (const item of items) {
        const key = `${item.code}|${item.label}`;
        totals.set(key, { code: item.code, value: (totals.get(key)?.value ?? 0) + item.value });
      }
    }
  }
  return [...totals.values()].filter(item => item.value > 0).sort((a, b) => b.value - a.value);
}

const latestAccount = must(stateAccount.series.at(-1), "ultimo anno di state-account.json");
const accountMissions = missionTotals(latestAccount);
const accountMissionTotal = accountMissions.reduce((sum, item) => sum + item.value, 0);
const firstMission = must(accountMissions[0], "missione più grande del rendiconto");

check(run, "TAS-01", "l'h1 è «Dove vanno le mie tasse?»", async ({ open }) => {
  const page = await open(TAX);
  assert.equal((await firstScreen(page)).h1, "Dove vanno le mie tasse?");
});

check(run, "TAS-02", "la prima frase dà IRPEF di 30.000 €, voce più grande, quota ed euro dal rendiconto (IT e EN)", async ({ open }) => {
  const page = await open(TAX);
  const sentence = await textOf(page, "#tax-answer");
  const found =
    /^Con un reddito di 30\.000 € paghi circa (\d[\d.]*) € di IRPEF \(stima del portale\)\. Divisa come la spesa dello Stato, la voce più grande è “(.+)”: il ([\d,]+)%, cioè (\d[\d.]*) €\.$/.exec(
      sentence
    );
  assert.ok(found, `la frase non ha la forma attesa: ${sentence}`);
  const irpef = italianNumber(must(found[1], "IRPEF"));
  assert.equal(irpef, Math.round(estimateIrpef(EXAMPLE_INCOME)), "l'IRPEF viene dagli scaglioni dichiarati nel metodo");
  assert.equal(irpef, 7100, "con gli scaglioni in vigore, 30.000 € danno 7.100 € di IRPEF");
  const share = italianNumber(must(found[3], "quota"));
  assert.equal(share, Math.round((firstMission.value / accountMissionTotal) * 1000) / 10, "la quota è quella della missione più grande nel rendiconto");
  const euros = italianNumber(must(found[4], "euro"));
  assert.ok(Math.abs(euros - (irpef * firstMission.value) / accountMissionTotal) <= 1, `gli euro (${euros}) seguono la quota sulla IRPEF`);

  const english = await open(TAX, { lang: "en" });
  const englishSentence = await textOf(english, "#tax-answer");
  assert.match(englishSentence, /^With an income of .*30,000 you pay about .*7,100 of IRPEF/, englishSentence);
  assert.ok(!/\b(null|undefined|NaN)\b/.test(englishSentence));
});

for (const theme of THEMES_BOTH) {
  check(run, "TAS-03", `a 390×844 (${theme}): frase, totale in grande uguale all'IRPEF e nel colore delle risposte, prime tre righe`, async ({ open }) => {
    const page = await open(TAX, { width: 390, height: 844, theme });
    const screen = await firstScreen(page);
    assert.ok(screen.answerInFirstScreen, `la frase finisce a ${screen.answerBottom} px`);
    const sentenceIrpef = italianNumber(must(/paghi circa (\d[\d.]*) €/.exec(plain(screen.answer)), "IRPEF nella frase")[1] ?? "");
    const total = page.locator("#tax-receipt header b");
    const totalBox = await boxOf(total);
    assert.ok(totalBox.top >= screen.answerBottom, "il totale sta sotto la frase");
    assert.ok(totalBox.bottom <= 844, `il totale finisce a ${Math.round(totalBox.bottom)} px`);
    assert.equal(italianNumber(await total.innerText()), sentenceIrpef, "il totale è l'IRPEF della frase");
    assert.equal(await colorOf(total), await themeColor(page, "--primary"), "il totale è nel colore delle risposte (--primary)");
    const rows = page.locator("#tax-receipt [data-mission]");
    for (let index = 0; index < 3; index += 1) {
      const box = await boxOf(rows.nth(index));
      assert.ok(box.top >= totalBox.bottom, `la riga ${index + 1} sta sotto il totale`);
      assert.ok(box.bottom <= 844, `la riga ${index + 1} finisce a ${Math.round(box.bottom)} px`);
    }
  });
}

for (const width of [390, 820, 1199]) {
  check(run, "TAS-04", `a ${width} px lo scontrino viene prima del modulo`, async ({ open }) => {
    const page = await open(TAX, { width });
    const receipt = await boxOf(page.locator("#tax-receipt"));
    const form = await boxOf(page.locator("#tax-form"));
    assert.ok(receipt.bottom <= form.top + 1, `scontrino ${Math.round(receipt.top)}–${Math.round(receipt.bottom)}, modulo da ${Math.round(form.top)}`);
  });
}

for (const width of [1200, 1280, 1440]) {
  check(run, "TAS-04", `a ${width} px lo scontrino sta a sinistra, modulo e contributi a destra`, async ({ open }) => {
    const page = await open(TAX, { width, height: 900 });
    const receipt = await boxOf(page.locator("#tax-receipt"));
    const form = await boxOf(page.locator("#tax-form"));
    const contributions = await boxOf(page.locator("#tax-contrib"));
    assert.ok(receipt.right <= form.left + 1, `scontrino fino a ${Math.round(receipt.right)} px, modulo da ${Math.round(form.left)}`);
    assert.ok(receipt.right <= contributions.left + 1, `i contributi partono a ${Math.round(contributions.left)} px`);
    assert.ok(Math.abs(form.left - contributions.left) <= 1, "modulo e contributi stanno nella stessa colonna");
  });
}

check(run, "TAS-05", "cinque righe aperte e «Altre 8 righe» chiuso sotto i 1200 px, aperto da 1200 px", async ({ open }) => {
  for (const width of [390, 820, 1199]) {
    const page = await open(TAX, { width });
    const rows = await receiptRows(page);
    assert.equal(rows.length, 13, "tredici righe in tutto");
    const more = page.locator("details.tax-receipt-more");
    assert.equal(await more.locator("summary").innerText(), "Altre 8 righe dello scontrino");
    assert.equal(await more.evaluate(element => element instanceof HTMLDetailsElement && element.open), false, `chiuso a ${width} px`);
    const shown = await page
      .locator("#tax-receipt [data-mission]")
      .evaluateAll(buttons => buttons.filter(button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length);
    assert.equal(shown, 5, `a ${width} px si vedono cinque righe`);
  }
  for (const width of [1200, 1280]) {
    const page = await open(TAX, { width, height: 900 });
    const more = page.locator("details.tax-receipt-more");
    assert.equal(await more.evaluate(element => element instanceof HTMLDetailsElement && element.open), true, `aperto a ${width} px`);
    const shown = await page
      .locator("#tax-receipt [data-mission]")
      .evaluateAll(buttons => buttons.filter(button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length);
    assert.equal(shown, 13, `a ${width} px si vedono tutte le righe`);
  }
});

check(run, "TAS-06", "la voce più grande della frase è la prima riga, con la stessa quota e gli stessi euro", async ({ open }) => {
  const page = await open(TAX);
  const sentence = await textOf(page, "#tax-answer");
  const found = must(/la voce più grande è “(.+)”: il ([\d,]+)%, cioè (\d[\d.]*) €/.exec(sentence), `frase: ${sentence}`);
  const first = must((await receiptRows(page))[0], "prima riga");
  assert.equal(plain(first.label), plain(must(found[1], "voce")));
  assert.equal(first.share, italianNumber(must(found[2], "quota")));
  assert.equal(first.euros, italianNumber(must(found[3], "euro")));
});

check(run, "TAS-07", "sotto lo scontrino la riga del prestito: fuori dal totale, con i miliardi del bilancio e il calcolo del portale", async ({ open }) => {
  const page = await open(TAX);
  const note = page.locator("#tax-borrowed");
  assert.ok(await isShown(note), "la riga del prestito si vede");
  const receipt = await boxOf(page.locator("#tax-receipt"));
  assert.ok((await boxOf(note)).top >= receipt.bottom - 1, "sta sotto lo scontrino");
  const text = await textOf(page, "#tax-borrowed");
  const spending = latestAccount.actual.finalSpending;
  const revenue = latestAccount.actual.finalRevenue;
  const expectedBorrowed = Math.round(7100 * (spending / revenue - 1));
  const found = must(
    /^Il bilancio (\d{4}) autorizzava ([\d,]+) mld € di spese a fronte di ([\d,]+) mld € di entrate previste: la differenza si copre con prestiti\. Nella stessa proporzione, le spese autorizzate a tuo nome superano la tua IRPEF di circa (\d[\d.]*) € \(calcolo del portale\)\.$/.exec(
      text
    ),
    `frase del prestito: ${text}`
  );
  assert.equal(Number(found[1]), latestAccount.year);
  assert.equal(found[2], oneDecimal.format(spending / 1e9));
  assert.equal(found[3], oneDecimal.format(revenue / 1e9));
  assert.ok(Math.abs(italianNumber(must(found[4], "prestito")) - expectedBorrowed) <= 1, `prestito ${found[4]} contro ${expectedBorrowed}`);
  const rowsTotal = (await receiptRows(page)).reduce((sum, row) => sum + row.euros, 0);
  assert.equal(rowsTotal, await receiptTotal(page), "il prestito non entra nel totale dello scontrino");
});

check(run, "TAS-08", "scrivere un altro reddito aggiorna frase, totale, righe, prestito e «Lo sapevi?»", async ({ open }) => {
  const page = await open(TAX);
  const before = {
    sentence: await textOf(page, "#tax-answer"),
    total: await receiptTotal(page),
    rows: (await receiptRows(page)).map(row => row.euros).join(),
    borrowed: await textOf(page, "#tax-borrowed"),
    facts: await textOf(page, "#tax-facts"),
    contributions: await textOf(page, "#tax-contrib")
  };
  await setIncome(page, 50_000);
  assert.match(await textOf(page, "#tax-answer"), /^Con un reddito di 50\.000 € paghi circa 13\.700 € di IRPEF/);
  assert.equal(await receiptTotal(page), 13_700);
  assert.notEqual((await receiptRows(page)).map(row => row.euros).join(), before.rows, "le righe cambiano");
  assert.notEqual(await textOf(page, "#tax-borrowed"), before.borrowed, "la riga del prestito cambia");
  assert.notEqual(await textOf(page, "#tax-facts"), before.facts, "«Lo sapevi?» cambia");
  assert.notEqual(await textOf(page, "#tax-contrib"), before.contributions, "i contributi cambiano");
  assert.notEqual(await textOf(page, "#tax-answer"), before.sentence);
  assert.notEqual(await receiptTotal(page), before.total);
});

for (const value of [30_000, 50_000, 12_345, 250_000]) {
  check(run, "TAS-09", `con ${integerFormat.format(value)} € le righe sommano al totale, che è l'IRPEF stimata`, async ({ open }) => {
    const page = await open(TAX);
    await setIncome(page, value);
    const expected = Math.round(estimateIrpef(value));
    const total = await receiptTotal(page);
    const rows = await receiptRows(page);
    assert.equal(total, expected, "il totale è l'IRPEF a scaglioni");
    assert.equal(
      rows.reduce((sum, row) => sum + row.euros, 0),
      total,
      "le righe, in euro interi, sommano al totale"
    );
    assert.ok(rows.every(row => Number.isInteger(row.euros)));
    if (value === 50_000) assert.equal(total, 13_700, "per 50.000 € l'IRPEF stimata è 13.700 €");
    assert.equal(italianNumber(must(/paghi circa (\d[\d.]*) €/.exec(await textOf(page, "#tax-answer")), "IRPEF nella frase")[1] ?? ""), total);
  });
}

check(run, "TAS-10", "«Usa il reddito medio dichiarato» scrive quell'importo nel reddito e aggiorna tutto", async ({ open }) => {
  const page = await open(TAX);
  const button = page.locator("#tax-average");
  const label = await button.innerText();
  const average = italianNumber(must(/\(([\d.]+) €\)/.exec(plain(label)), `etichetta del pulsante: ${label}`)[1] ?? "");
  await button.click();
  await settle(page);
  assert.equal(Number(await page.locator("#tax-income").inputValue()), average);
  assert.match(await textOf(page, "#tax-answer"), new RegExp(`^Con un reddito di ${integerFormat.format(average).replace(".", "\\.")} € paghi circa`));
  assert.equal(await receiptTotal(page), Math.round(estimateIrpef(average)));
});

toConfirm(run, "TAS-11", "correggere a mano l'IRPEF: frase, scontrino e nota del modulo", async ({ open, observe }) => {
  const page = await open(TAX);
  await page.locator("#tax-amount").fill("5000");
  await settle(page);
  const sentence = await textOf(page, "#tax-answer");
  assert.match(sentence, /^Con un reddito di 30\.000 € paghi 5\.000 € di IRPEF, l’importo scritto da te\./);
  assert.equal(await receiptTotal(page), 5000);
  assert.equal(
    (await receiptRows(page)).reduce((sum, row) => sum + row.euros, 0),
    5000,
    "le righe sommano all'importo scritto"
  );
  const note = await textOf(page, "#tax-note");
  observe("nota del modulo", note);
  assert.match(note, /stima a scaglioni sarebbe 7\.100 €/, "la nota dice qual era la stima del portale");
});

toConfirm(
  run,
  "TAS-12",
  "reddito a 0: niente scontrino di righe a 0 €, la pagina chiede un reddito o l'IRPEF, il prestito sparisce",
  async ({ open, observe }) => {
    const page = await open(TAX);
    await setIncome(page, 0);
    const sentence = await textOf(page, "#tax-answer");
    const receipt = await textOf(page, "#tax-receipt");
    observe("frase", sentence);
    observe("scontrino", receipt);
    observe("nota", await textOf(page, "#tax-note"));
    assert.equal((await receiptRows(page)).length, 0, "nessuna riga a 0 €");
    assert.ok(!(await isShown(page.locator("#tax-borrowed"))), "la riga del prestito sparisce");
    assert.match(sentence, /Scrivi un reddito, oppure direttamente l’IRPEF che paghi/);
  }
);

toConfirm(run, "TAS-13", "reddito oltre il massimo del campo (10.000.000 €)", async ({ open, observe }) => {
  const page = await open(TAX);
  for (const value of [10_000_000, 15_000_000]) {
    await setIncome(page, value);
    observe(`frase con ${value}`, await textOf(page, "#tax-answer"));
    observe(`campo valido con ${value}`, await page.locator("#tax-income").evaluate(element => element instanceof HTMLInputElement && element.validity.valid));
    observe(`totale con ${value}`, (await page.locator("#tax-receipt header b").count()) === 0 ? null : await receiptTotal(page));
  }
  assert.equal(await page.locator("#tax-income").getAttribute("max"), "10000000", "il campo dichiara il suo massimo");
  assert.ok((await consoleErrors(page)).length === 0, "nessun errore in console");
});

check(run, "TAS-14", "senza il dettaglio per missione frase e scontrino dicono che non si può compilare", async ({ open }) => {
  const page = await open(TAX, {
    prepare: target =>
      routeSnapshot(target, "state-account", snapshot => ({
        ...snapshot,
        series: snapshot.series.map((row, index) =>
          index === snapshot.series.length - 1 ? { ...row, deepDetails: { ...row.deepDetails, currentSpending: {}, capitalSpending: {} } } : row
        )
      }))
  });
  const sentence = await textOf(page, "#tax-answer");
  const receipt = await textOf(page, "#tax-receipt");
  assert.match(sentence, /non si può compilare/);
  assert.match(receipt, /non si può compilare/);
  assert.ok(!/in caricamento|Stiamo caricando/.test(`${sentence} ${receipt}`), "non resta «in caricamento»");
});

check(run, "TAS-15", "toccare una riga la apre col nome ufficiale «Nel rendiconto», aria-expanded segue, il fuoco resta sulla riga", async ({ open }) => {
  const page = await open(TAX);
  const row = page.locator('#tax-receipt [data-mission="003"]');
  await row.click();
  await settle(page);
  assert.equal(await row.getAttribute("aria-expanded"), "true");
  const detail = page.locator("#tax-receipt .tax-line-detail");
  assert.ok(await isShown(detail), "la riga si apre e dice che cosa contiene");
  assert.match(await textOf(page, "#tax-receipt .tax-line-official"), /^Nel rendiconto: “.+”$/);
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-mission")), "003", "il fuoco resta sulla riga");
  await row.click();
  await settle(page);
  assert.equal(await row.getAttribute("aria-expanded"), "false");
  assert.equal(await page.locator("#tax-receipt .tax-line-detail").count(), 0, "la riga si richiude");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-mission")), "003");
});

check(run, "TAS-16", "le righe piegate si raggiungono a dettaglio aperto; il dettaglio non si apre né si chiude da solo", async ({ open }) => {
  const page = await open(TAX, { width: 390 });
  const more = page.locator("details.tax-receipt-more");
  const folded = page.locator("details.tax-receipt-more [data-mission]").first();
  const isOpen = (): Promise<boolean> => more.evaluate(element => element instanceof HTMLDetailsElement && element.open);
  assert.ok(!(await isShown(folded)), "a dettaglio chiuso una riga piegata non si vede");
  assert.equal(await toggleSummary(more), true, "il lettore apre il dettaglio");
  await folded.click();
  await settle(page);
  assert.equal(await folded.getAttribute("aria-expanded"), "true", "toccata, la riga piegata si apre");
  assert.equal(await isOpen(), true, "il dettaglio resta aperto");
  // Chiuso dal lettore con la voce scelta, resta chiuso anche scrivendo un altro reddito.
  assert.equal(await toggleSummary(more), false);
  await setIncome(page, 40_000);
  assert.equal(await isOpen(), false, "il dettaglio non si riapre da solo");
});

check(run, "TAS-17", "aprire o chiudere «Altre 8 righe» e scrivere un altro reddito lascia il dettaglio come il lettore l'ha lasciato", async ({ open }) => {
  const small = await open(TAX, { width: 390 });
  const smallMore = small.locator("details.tax-receipt-more");
  assert.equal(await toggleSummary(smallMore), true);
  await setIncome(small, 45_000);
  assert.equal(await smallMore.evaluate(element => element instanceof HTMLDetailsElement && element.open), true, "aperto dal lettore, resta aperto");
  assert.equal(await toggleSummary(smallMore), false);
  await setIncome(small, 20_000);
  assert.equal(await smallMore.evaluate(element => element instanceof HTMLDetailsElement && element.open), false, "richiuso dal lettore, resta chiuso");

  const large = await open(TAX, { width: 1280, height: 900 });
  const largeMore = large.locator("details.tax-receipt-more");
  assert.equal(await toggleSummary(largeMore), false);
  await setIncome(large, 45_000);
  assert.equal(await largeMore.evaluate(element => element instanceof HTMLDetailsElement && element.open), false, "chiuso dal lettore a 1280 px, resta chiuso");
});

check(run, "TAS-18", "i contributi stanno in un riquadro separato dallo scontrino e vanno all'INPS, non allo Stato", async ({ open }) => {
  const page = await open(TAX);
  const text = await textOf(page, "#tax-contrib");
  assert.match(text, /riguarda solo l’IRPEF/);
  assert.match(text, /non vanno allo Stato ma all’INPS/);
  assert.equal(await page.locator("#tax-receipt #tax-contrib, #tax-contrib #tax-receipt").count(), 0, "non è dentro lo scontrino");
  const receipt = await boxOf(page.locator("#tax-receipt"));
  const contributions = await boxOf(page.locator("#tax-contrib"));
  assert.ok(contributions.top >= receipt.bottom - 1 || contributions.left >= receipt.right - 1, "sta fuori dal riquadro dello scontrino");
  assert.equal(await receiptTotal(page), 7100, "il totale dello scontrino è la sola IRPEF");
});

check(run, "TAS-19", "«Lo sapevi?» parte dalla tua IRPEF: interessi uguali alla riga del debito, velocità «il bilancio autorizza»", async ({ open }) => {
  const page = await open(TAX);
  const interestRow = must(
    (await receiptRows(page)).find(row => row.code === "034"),
    "riga del debito pubblico (034)"
  );
  const facts = await textOf(page, "#tax-facts");
  const found = must(/(\d[\d.]*) € non comprano niente/.exec(facts), `interessi in «Lo sapevi?»: ${facts}`);
  assert.equal(italianNumber(must(found[1], "interessi")), interestRow.euros, "gli interessi sono gli euro della riga del debito dello scontrino");
  assert.match(facts, /Il bilancio autorizza circa [\d.]+ € di spese al secondo/);
  assert.match(facts, /la tua IRPEF \(7\.100 €\) ne copre/);
  assert.ok(!/lo Stato spende/i.test(facts));
});

check(run, "TAS-20", "«Cambia il reddito ↓» e «Fonte e metodo ↓» portano al modulo e al metodo", async ({ open }) => {
  const page = await open(TAX, { width: 390 });
  const section = page.locator(".section-heading");
  await section.getByRole("link", { name: "Cambia il reddito ↓" }).click();
  await page.waitForURL(url => url.hash === "#tax-form");
  await settleScroll(page);
  const form = await boxOf(page.locator("#tax-form"));
  assert.ok(form.top >= -1 && form.top < 400, `il modulo è in vista (bordo superiore a ${Math.round(form.top)} px)`);
  await scrollToTop(page);
  await section.getByRole("link", { name: "Fonte e metodo ↓" }).click();
  await page.waitForURL(url => url.hash === "#tax-boundary");
  await settleScroll(page);
  const method = await boxOf(page.locator("#tax-boundary"));
  assert.ok(method.top >= -1 && method.top < 400, `il metodo è in vista (bordo superiore a ${Math.round(method.top)} px)`);
});

check(run, "TAS-21", "«scaglioni» e «contributi» portano al vocabolario, nella lingua della pagina", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(TAX, { lang });
    const prefix = lang === "it" ? "/vocabolario#" : "/en/vocabolario#";
    const hrefs = await page.locator('a[href*="vocabolario#"]').evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
    assert.ok(hrefs.includes(`${prefix}scaglione`), `${lang}: manca il collegamento a #scaglione (${hrefs.join(", ")})`);
    assert.ok(hrefs.includes(`${prefix}contributi-sociali`), `${lang}: manca il collegamento a #contributi-sociali`);
    assert.ok(hrefs.every(href => href.startsWith(prefix)));
  }
  const page = await open(TAX);
  await page.locator('#tax-boundary a[href="/vocabolario#scaglione"]').click();
  await page.waitForURL(url => url.pathname === "/vocabolario" && url.hash === "#scaglione");
  await page.waitForSelector("#scaglione");
  assert.ok(await isShown(page.locator("#scaglione")), "la parola esiste nel vocabolario");
});

check(run, "TAS-22", "le righe sommano al totale, e il totale è l'IRPEF della frase, non l'IRPEF più il prestito", async ({ open }) => {
  const page = await open(TAX);
  for (const value of [EXAMPLE_INCOME, 18_000, 85_000]) {
    await setIncome(page, value);
    const total = await receiptTotal(page);
    const sentenceIrpef = italianNumber(must(/paghi circa (\d[\d.]*) €/.exec(await textOf(page, "#tax-answer")), "IRPEF nella frase")[1] ?? "");
    assert.equal(total, sentenceIrpef, `${value} €: il totale è l'IRPEF della frase`);
    assert.equal(
      (await receiptRows(page)).reduce((sum, row) => sum + row.euros, 0),
      total,
      `${value} €: le righe sommano al totale`
    );
    const borrowed = italianNumber(must(/superano la tua IRPEF di circa (\d[\d.]*) €/.exec(await textOf(page, "#tax-borrowed")), "prestito")[1] ?? "");
    assert.notEqual(total, sentenceIrpef + borrowed, "il totale non è l'IRPEF più il prestito");
  }
});

for (const theme of THEMES_BOTH) {
  check(run, "TAS-23", `il totale dello scontrino è nel colore delle risposte, non nell'inchiostro (${theme})`, async ({ open }) => {
    const page = await open(TAX, { theme });
    const color = await colorOf(page.locator("#tax-receipt header b"));
    assert.equal(color, await themeColor(page, "--primary"));
    assert.notEqual(color, await themeColor(page, "--ink"));
  });
}

check(run, "TAS-24", "«il bilancio autorizza» e mai «lo Stato spende» (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(TAX, { lang });
    await setIncome(page, 42_000);
    const text = normalizeText(await page.locator("main").innerText());
    assert.ok(!/lo Stato spende|the State spends/i.test(text), `${lang}: «lo Stato spende» compare nel testo`);
    assert.match(text, lang === "it" ? /Il bilancio autorizza/ : /budget authori[sz]es/i);
  }
});

for (const width of [390, 820, 1100]) {
  check(run, "TAS-25", `a ${width} px il modulo non sta prima dello scontrino`, async ({ open }) => {
    const page = await open(TAX, { width });
    const receipt = await boxOf(page.locator("#tax-receipt"));
    const form = await boxOf(page.locator("#tax-form"));
    assert.ok(form.top >= receipt.bottom - 1, `modulo da ${Math.round(form.top)} px, scontrino fino a ${Math.round(receipt.bottom)} px`);
  });
}

// ═══ /redditi (RED) ══════════════════════════════════════════════════════════════════════════

const INCOME = "/redditi";
const AGE_KEYS: readonly string[] = ["all", ...income.groups.map(group => group.key)];

// «69,7–81,3%» → [69.7, 81.3]; «1,1%» → [1.1].
function percentsIn(text: string): number[] {
  return [...text.matchAll(/\d+(?:,\d+)?/g)].map(match => italianNumber(match[0]));
}

// Quello che il confronto deve scrivere per «dichiarano meno di te»: due estremi in percento, arrotondati
// verso l'esterno come dice la pagina («Gli estremi dell'intervallo si arrotondano verso l'esterno»).
function expectedPercents([low, high]: CountBounds, total: number): readonly [number, number] {
  return [Math.floor((low / total) * 1000) / 10, Math.ceil((high / total) * 1000) / 10];
}

function comparisonFor(amount: number, ageKey: string): { readonly below: CountBounds; readonly total: number; readonly bandLabel: string } {
  const group = income.groups.find(item => item.key === ageKey);
  const comparison = group === undefined ? nationalComparison(income, amount) : compareIncome(income.bands, group, amount);
  return { below: comparison.below, total: comparison.total, bandLabel: must(income.bands[locateIncome(income.bands, amount)], "classe del reddito").label };
}

async function submitIncome(page: Page, amount: string, ageKey = "all"): Promise<void> {
  await page.locator("#income-amount").fill(amount);
  await page.locator("#income-age").selectOption(ageKey);
  await page.locator("#income-submit").click();
  await settle(page);
}

// Il numero grande del confronto: «69,7–81,3%».
async function resultHeadline(page: Page): Promise<string> {
  return textOf(page, "#income-result h3 strong");
}

// Quante colonne d'età si vedono nella tabella.
async function visibleAgeColumns(page: Page): Promise<readonly string[]> {
  return page
    .locator("#income-distribution thead th[data-income-cohort]")
    .evaluateAll(headers =>
      headers
        .filter(header => header.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .map(header => header.getAttribute("data-income-cohort") ?? "")
    );
}

async function cohortWidth(page: Page, key: string): Promise<number> {
  return (await boxOf(page.locator(`#income-distribution thead th[data-income-cohort="${key}"]`))).width;
}

for (const lang of LANGS_BOTH) {
  check(run, "RED-01", `l'h1 è la domanda dei redditi (${lang})`, async ({ open }) => {
    const page = await open(INCOME, { lang });
    const expected = lang === "it" ? "Quanto dichiarano gli italiani, e tu dove ti collochi?" : "How much do Italians declare, and where do you stand?";
    assert.equal((await firstScreen(page)).h1, expected);
  });
}

check(run, "RED-02", "la prima frase dà anno, milioni di persone e le due quote, senza promesse", async ({ open }) => {
  const page = await open(INCOME);
  const sentence = await textOf(page, "[data-income-lead]");
  const found = must(
    /^Nel (\d{4}) hanno dichiarato un reddito ([\d,]+) milioni di persone\. Sotto i 20\.000 euro l’anno: (.+) di loro\. Sopra i 50\.000: (.+)\.$/.exec(
      sentence
    ),
    `frase: ${sentence}`
  );
  assert.equal(Number(found[1]), income.taxYear);
  assert.equal(found[2], new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(income.total / 1_000_000));
  const share = (test: (lower: number | null, upper: number | null) => boolean): readonly [number, number] => {
    let low = 0;
    let high = 0;
    for (const group of income.groups) {
      const indices = income.bands.flatMap((band, index) => (test(band.lower, band.upper) ? [index] : []));
      const known = indices.reduce((sum, index) => sum + (group.counts[index] ?? 0), 0);
      const missing = group.counts.flatMap((value, index) => (value === null ? [index] : []));
      const residual = group.total - group.counts.reduce<number>((sum, value) => sum + (value ?? 0), 0);
      const included = missing.filter(index => indices.includes(index)).length;
      low += known + (included !== 0 && included === missing.length ? residual : 0);
      high += known + (included !== 0 ? residual : 0);
    }
    return [(low / income.total) * 100, (high / income.total) * 100];
  };
  const under = share((_lower, upper) => upper !== null && upper <= 20_000);
  const over = share(lower => lower !== null && lower >= 50_000);
  for (const [text, [low, high]] of [
    [must(found[3], "quota sotto"), under],
    [must(found[4], "quota sopra"), over]
  ] as const) {
    for (const value of percentsIn(text))
      assert.ok(value >= Math.floor(low) && value <= Math.ceil(high), `${value}% fuori da ${low.toFixed(1)}–${high.toFixed(1)}%`);
  }
  assert.ok(!/\b(Qui vedi|qui potrai|scopri|esplora)\b/i.test(sentence), "nessuna promessa");
});

check(run, "RED-03", "a 390 px sotto la frase «Fonte e metodo ↓» e «Dove ti collochi? ↓» stanno su una riga, alti 44 px", async ({ open }) => {
  const page = await open(INCOME, { width: 390 });
  const sentence = await boxOf(page.locator("[data-income-lead]"));
  const method = page.locator(".income-intro-links a", { hasText: "Fonte e metodo" });
  const personal = page.locator(".income-intro-links a", { hasText: "Dove ti collochi?" });
  const methodBox = await boxOf(method);
  const personalBox = await boxOf(personal);
  assert.ok(methodBox.top >= sentence.bottom - 1 && personalBox.top >= sentence.bottom - 1, "stanno sotto la frase");
  assert.ok(Math.abs(methodBox.top - personalBox.top) <= 2, `su una riga: ${Math.round(methodBox.top)} contro ${Math.round(personalBox.top)}`);
  assert.ok(methodBox.height >= 44 && personalBox.height >= 44, `alti ${methodBox.height} e ${personalBox.height} px`);
});

check(run, "RED-04", "prima schermata a 390×844: h1 e frase, poi «Fascia d'età» sopra la tabella, intestazione e prime tre fasce", async ({ open }) => {
  const page = await open(INCOME, { width: 390, height: 844 });
  const screen = await firstScreen(page);
  assert.ok(screen.h1InFirstScreen && screen.answerInFirstScreen, "h1 e frase nella prima schermata");
  const picker = await boxOf(page.locator("#income-distribution-age"));
  const pickerBox = await boxOf(page.locator(".income-cohort-picker"));
  const table = await boxOf(page.locator("#income-distribution table"));
  assert.ok(pickerBox.top >= screen.answerBottom, "il menu sta dopo la frase");
  assert.ok(picker.bottom <= table.top + 1, "il menu sta sopra la tabella");
  const head = await boxOf(page.locator("#income-distribution thead"));
  assert.ok(head.bottom <= 844, `l'intestazione della tabella finisce a ${Math.round(head.bottom)} px`);
  const bands = page.locator(".income-band-button");
  for (let index = 0; index < 3; index += 1) {
    const box = await boxOf(bands.nth(index));
    assert.ok(box.bottom <= 844, `la fascia ${index + 1} finisce a ${Math.round(box.bottom)} px`);
  }
});

check(run, "RED-05", "sotto i 768 px una colonna d'età alla volta, da 768 px la tabella intera", async ({ open }) => {
  for (const width of [390, 767]) {
    const page = await open(INCOME, { width });
    assert.equal((await visibleAgeColumns(page)).length, 1, `a ${width} px una colonna`);
    assert.ok(await isShown(page.locator("#income-distribution-age")), `a ${width} px il menu «Fascia d'età» si vede`);
  }
  for (const width of [768, 820, 1280]) {
    const page = await open(INCOME, { width });
    assert.deepEqual(await visibleAgeColumns(page), AGE_KEYS, `a ${width} px tutte le colonne`);
  }
});

for (const width of [390, 767]) {
  check(run, "RED-06", `a ${width} px «Tocca o clicca una fascia…» sta sotto la tabella`, async ({ open }) => {
    const page = await open(INCOME, { width });
    const hint = page.locator(".income-tap-hint");
    assert.match(await textOf(page, ".income-tap-hint"), /^Tocca o clicca una fascia/);
    assert.ok(await isShown(hint));
    const table = await boxOf(page.locator("#income-distribution"));
    assert.ok((await boxOf(hint)).top >= table.bottom - 1, "sta sotto la tabella");
  });
}

check(run, "RED-07", "cambiare «Fascia d'età» mostra la colonna scelta", async ({ open }) => {
  const page = await open(INCOME, { width: 390 });
  const select = page.locator("#income-distribution-age");
  const options = await select.locator("option").evaluateAll(items => items.map(item => ({ value: item.getAttribute("value") ?? "", text: item.textContent })));
  assert.deepEqual(
    options.map(option => option.value),
    AGE_KEYS
  );
  assert.deepEqual(
    options.map(option => option.text),
    ["Tutte le età", "0–14 anni", "15–24 anni", "25–44 anni", "45–64 anni", "65 anni e oltre"]
  );
  for (const option of options) {
    await select.selectOption(option.value);
    await settle(page);
    assert.deepEqual(await visibleAgeColumns(page), [option.value], `colonna per «${option.text}»`);
    const header = plain(await page.locator(`#income-distribution thead th[data-income-cohort="${option.value}"]`).innerText());
    assert.ok(header.includes(option.text), `intestazione «${header}» per «${option.text}»`);
  }
});

toConfirm(
  run,
  "RED-08",
  "toccare una fascia apre i valori dettagliati; la colonna resta larga; richiudere riporta il fuoco sul pulsante",
  async ({ open, observe }) => {
    const page = await open(INCOME, { width: 390 });
    const before = await cohortWidth(page, "all");
    observe("larghezza della colonna prima", Math.round(before));
    const band = page.locator(".income-band-button").nth(2);
    await band.click();
    await settle(page);
    const panel = page.locator("#income-row-detail-2");
    assert.ok(await isShown(panel), "si apre la riga dei valori dettagliati");
    assert.equal(await band.getAttribute("aria-expanded"), "true");
    const after = await cohortWidth(page, "all");
    observe("larghezza della colonna dopo", Math.round(after));
    assert.ok(Math.abs(after - before) <= 2 && after >= 240, `la colonna passa da ${before} a ${after} px`);
    await band.click();
    await settle(page);
    assert.ok(!(await isShown(panel)), "toccandola di nuovo la riga si chiude");
    await band.click();
    await panel.locator(".income-row-close").click();
    await settle(page);
    assert.ok(!(await isShown(panel)), "la × chiude la riga");
    const focused = await page.evaluate(() => `${document.activeElement?.className ?? ""} ${document.activeElement?.getAttribute("data-income-row") ?? ""}`);
    observe("fuoco dopo la ×", focused);
    assert.equal(focused, "income-band-button 2", "il fuoco torna sul pulsante della fascia");
  }
);

check(run, "RED-09", "«Mostra tutte le 34 classi MEF» passa dalle 9 fasce alle 34 classi ufficiali e torna indietro", async ({ open }) => {
  const page = await open(INCOME, { width: 1280 });
  const toggle = page.locator("#income-detail");
  assert.equal(await page.locator(".income-data-row").count(), 9);
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  assert.equal(await toggle.innerText(), "Mostra tutte le 34 classi MEF");
  await toggle.click();
  await settle(page);
  assert.equal(await toggle.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".income-data-row").count(), income.bands.length, "una riga per classe ufficiale");
  assert.equal(income.bands.length, 34);
  await toggle.click();
  await settle(page);
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator(".income-data-row").count(), 9, "tornano le 9 fasce");
});

for (const amount of [30_000, 12_345, 80_000, 250_000]) {
  check(
    run,
    "RED-10",
    `con ${integerFormat.format(amount)} € il confronto è un intervallo, con la classe MEF, i contribuenti e il calcolo del portale`,
    async ({ open }) => {
      const page = await open(INCOME, { width: 1280 });
      await submitIncome(page, String(amount));
      const expected = comparisonFor(amount, "all");
      const [low, high] = expectedPercents(expected.below, expected.total);
      const shown = percentsIn(await resultHeadline(page));
      assert.ok(expected.below[0] !== expected.below[1], "per questi importi l'intervallo non è un punto");
      assert.equal(shown.length, 2, `un intervallo, non un punto: ${await resultHeadline(page)}`);
      assert.ok(
        Math.abs(must(shown[0], "minimo") - low) <= 0.11 && Math.abs(must(shown[1], "massimo") - high) <= 0.11,
        `${shown.join("–")} contro ${low}–${high}`
      );
      const text = await textOf(page, "#income-result");
      assert.ok(text.includes(`«${expected.bandLabel}»`), `il nome ufficiale della classe MEF «${expected.bandLabel}»`);
      assert.ok(text.includes(`${integerFormat.format(expected.total)} contribuenti`), "quanti contribuenti entrano nel confronto");
      assert.match(text, /calcolo del portale/);
      assert.ok((await boxOf(page.locator(".income-rank-band"))).width > 0, "la fascia evidenziata sulla barra si vede");
    }
  );
}

toConfirm(run, "RED-11", "scegliere una fascia d'età: il risultato è per quella fascia, con il confronto con tutta Italia", async ({ open, observe }) => {
  const page = await open(INCOME, { width: 1280 });
  await submitIncome(page, "30000", "25 - 44");
  const group = must(
    income.groups.find(item => item.key === "25 - 44"),
    "fascia 25–44"
  );
  const text = await textOf(page, "#income-result");
  observe("risultato", text);
  assert.match(text, /dei contribuenti di 25–44 anni dichiara meno di te/);
  assert.ok(text.includes(`${integerFormat.format(group.total)} contribuenti`));
  assert.match(text, /E rispetto a tutta Italia\?/, "sotto, il confronto con tutta Italia");
  const [low, high] = expectedPercents(comparisonFor(30_000, "25 - 44").below, group.total);
  const shown = percentsIn(await resultHeadline(page));
  assert.ok(Math.abs(must(shown[0], "minimo") - low) <= 0.11 && Math.abs(must(shown[1], "massimo") - high) <= 0.11);
});

toConfirm(run, "RED-12", "«Confronta →» col campo vuoto: messaggio d'errore e nessun risultato", async ({ open, observe }) => {
  const page = await open(INCOME, { width: 1280 });
  await page.locator("#income-submit").click();
  await settle(page);
  const error = page.locator("#income-input-error");
  observe("messaggio", await error.textContent());
  assert.ok(await isShown(error), "il messaggio si vede");
  assert.equal(await error.getAttribute("role"), "alert");
  assert.equal(normalizeText(await page.locator("#income-result").innerText()).includes("%"), false, "nessun risultato");
  // Un testo non numerico non si può scrivere in un campo number: il browser lo lascia vuoto.
  observe(
    "testo non numerico scrivibile nel campo",
    await page.locator("#income-amount").evaluate(element => element instanceof HTMLInputElement && element.type !== "number")
  );
});

toConfirm(run, "RED-13", "reddito 0 o negativo: accettato, con il suo intervallo", async ({ open, observe }) => {
  const page = await open(INCOME, { width: 1280 });
  for (const amount of [0, -5000]) {
    await submitIncome(page, String(amount));
    assert.ok(!(await isShown(page.locator("#income-input-error"))), `${amount} € è accettato`);
    const headline = await resultHeadline(page);
    observe(`intervallo per ${amount} €`, headline);
    assert.equal(percentsIn(headline).length >= 1, true);
    const expected = comparisonFor(amount, "all");
    assert.ok((await textOf(page, "#income-result")).includes(`«${expected.bandLabel}»`));
  }
});

toConfirm(run, "RED-14", "reddito molto alto (10.000.000 €): ultima classe ufficiale, intervallo, nessuna stima oltre la fonte", async ({ open, observe }) => {
  const page = await open(INCOME, { width: 1280 });
  await submitIncome(page, "10000000");
  const last = must(income.bands.at(-1), "ultima classe");
  const text = await textOf(page, "#income-result");
  observe("risultato", text);
  assert.ok(text.includes(`«${last.label}»`), `cade nell'ultima classe «${last.label}»`);
  const shown = percentsIn(await resultHeadline(page));
  assert.equal(shown.length, 2, "è un intervallo");
  assert.ok(must(shown[1], "massimo") <= 100);
});

toConfirm(run, "RED-15", "scrivere cifra per cifra: il risultato si aggiorna dopo una breve pausa, non a ogni tasto", async ({ open, observe }) => {
  const page = await open(INCOME, { width: 1280 });
  await submitIncome(page, "10000");
  const first = await resultHeadline(page);
  await page.locator("#income-amount").fill("");
  await page.locator("#income-amount").pressSequentially("90000", { delay: 30 });
  const immediately = await resultHeadline(page).catch(() => "");
  observe("subito dopo l'ultimo tasto", immediately);
  assert.equal(immediately, first, "a ogni tasto il risultato non cambia");
  await page.waitForTimeout(800);
  const afterPause = await resultHeadline(page).catch(() => "");
  observe("dopo la pausa", afterPause);
  assert.notEqual(afterPause, first, "dopo la pausa il risultato è quello nuovo");
  const [low] = expectedPercents(comparisonFor(90_000, "all").below, income.total);
  assert.ok(Math.abs(must(percentsIn(afterPause)[0], "minimo") - low) <= 0.11);
});

check(run, "RED-16", "i dettagli del metodo si aprono e si chiudono", async ({ open }) => {
  const page = await open(INCOME, { width: 390 });
  const all = page.locator("#fonti-redditi details");
  const count = await all.count();
  assert.ok(count >= 5, `${count} dettagli nel metodo`);
  for (let index = 0; index < count; index += 1) {
    const details = all.nth(index);
    const title = plain(await details.locator("summary").innerText());
    assert.equal(await toggleSummary(details), true, `«${title}» si apre`);
    assert.ok(await isShown(details.locator("p").first()), `«${title}» mostra il testo`);
    assert.equal(await toggleSummary(details), false, `«${title}» si chiude`);
  }
  const titles = await all.locator("summary").allInnerTexts();
  assert.ok(titles.some(title => plain(title).includes("Un intervallo, non una posizione inventata")));
  assert.ok(titles.some(title => plain(title).includes("Come trattiamo le celle non pubblicate?")));
});

check(run, "RED-17", "mai una percentuale sola al posto dell'intervallo, per redditi diversi", async ({ open }) => {
  const page = await open(INCOME, { width: 1280 });
  for (const amount of [0, 8000, 19_999, 30_000, 45_000, 60_000, 150_000, 1_000_000]) {
    await submitIncome(page, String(amount));
    const expected = comparisonFor(amount, "all");
    const shown = percentsIn(await resultHeadline(page));
    assert.equal(shown.length, expected.below[0] === expected.below[1] ? 1 : 2, `${amount} €: ${shown.join("–")} (modello: ${expected.below.join("–")})`);
    const text = await textOf(page, "#income-result");
    assert.ok(text.includes("La fascia evidenziata è l’intervallo possibile"), `${amount} €: la pagina dichiara l'intervallo`);
  }
});

for (const width of [768, 820, 1280]) {
  check(run, "RED-18", `a ${width} px il menu «Fascia d'età» non si vede`, async ({ open }) => {
    const page = await open(INCOME, { width });
    assert.ok(!(await isShown(page.locator("#income-distribution-age"))));
    assert.ok(!(await isShown(page.locator(".income-cohort-picker"))));
  });
}

check(run, "RED-19", "a 390 px la colonna scelta non si stringe quando si apre una fascia (9 fasce e 34 classi)", async ({ open }) => {
  const page = await open(INCOME, { width: 390 });
  for (const key of ["all", "25 - 44", "oltre 64"]) {
    await page.locator("#income-distribution-age").selectOption(key);
    for (const detailed of [false, true]) {
      if (detailed !== ((await page.locator("#income-detail").getAttribute("aria-pressed")) === "true")) await page.locator("#income-detail").click();
      await settle(page);
      const before = await cohortWidth(page, key);
      await page.locator(".income-band-button").nth(2).click();
      await settle(page);
      const after = await cohortWidth(page, key);
      assert.ok(Math.abs(after - before) <= 2, `${key} (${detailed ? 34 : 9} righe): da ${before} a ${after} px`);
      assert.ok(after >= 240, `${key}: ${after} px`);
      await page.locator(".income-band-button").nth(2).click();
    }
  }
});

check(run, "RED-20", "a 390 px un solo pulsante-cella per fascia: nove, non ventuno, e nella prima schermata non di più", async ({ open }) => {
  const page = await open(INCOME, { width: 390, height: 844 });
  const cells = page.locator(".income-cell-button");
  const shown = await cells.evaluateAll(
    buttons => buttons.filter(button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length
  );
  assert.equal(shown, 9, "una colonna per nove fasce");
  const inFirstScreen = await cells.evaluateAll(
    buttons =>
      buttons.filter(
        button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && button.getBoundingClientRect().bottom <= window.innerHeight
      ).length
  );
  assert.ok(inFirstScreen < 21, `${inFirstScreen} pulsanti-cella nella prima schermata`);
  assert.ok(inFirstScreen <= 9);
});

check(run, "RED-21", "i nomi ufficiali delle classi MEF restano visibili: nella tabella a 34 classi e nel risultato", async ({ open }) => {
  const page = await open(INCOME, { width: 1280 });
  await page.locator("#income-detail").click();
  await settle(page);
  const labels = await page
    .locator(".income-data-row .income-band-button")
    .evaluateAll(buttons => buttons.map(button => button.getAttribute("aria-label") ?? ""));
  assert.equal(labels.length, income.bands.length);
  income.bands.forEach((band, index) => {
    const label = plain(must(labels[index], `etichetta della riga ${index}`));
    assert.ok(label.startsWith("Dettagli: "), label);
    for (const bound of [band.lower, band.upper]) {
      if (bound !== null && bound !== 0)
        assert.ok(label.includes(integerFormat.format(Math.abs(bound))), `«${label}» non porta ${bound} (classe MEF «${band.label}»)`);
    }
    if (band.lower === 0 && band.upper === 0) assert.ok(label.includes("zero"), label);
  });
  await submitIncome(page, "30000");
  const expected = comparisonFor(30_000, "all");
  assert.ok((await textOf(page, "#income-result")).includes(`«${expected.bandLabel}»`));
});

// ═══ /catalogo (CAT) ═════════════════════════════════════════════════════════════════════════

const CATALOG = "/catalogo";
const catalogFamilies = catalog.families;

// «12 di 207» → 207; «21» → 21: il totale dei risultati, e la scritta accanto («famiglie»).
// Il conteggio dice «…» finché le pubblicazioni, che arrivano dopo da catalog.json, non ci sono:
// si aspetta la cifra prima di leggerla.
async function waitForResultCount(page: Page): Promise<void> {
  await page.locator("#result-count").filter({ hasText: /\d/ }).waitFor();
}

async function resultTotal(page: Page): Promise<number> {
  await waitForResultCount(page);
  const text = await textOf(page, "#result-count");
  return italianNumber(must(text.split(" di ").at(-1), "totale dei risultati"));
}

async function resultLabel(page: Page): Promise<string> {
  await waitForResultCount(page);
  return textOf(page, "#result-label");
}

async function shownCards(page: Page): Promise<number> {
  return page.locator("#dataset-grid .dataset-card:not(.dataset-card-skeleton)").count();
}

async function openFilters(page: Page): Promise<void> {
  const details = page.locator("details.catalog-filters");
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) await toggleSummary(details);
}

async function pickFilter(page: Page, id: "#content-filter" | "#theme-filter" | "#cadence-filter", value: string): Promise<void> {
  await openFilters(page);
  await page.locator(id).selectOption(value);
  await settle(page);
}

// Le combinazioni di contenuto e tema che lo snapshot dà con esattamente `count` famiglie.
function filterCombos(count: number): readonly { readonly content: string; readonly theme: string }[] {
  const contents = [...new Set(catalogFamilies.map(family => family.contentType))];
  const themes = ["", ...new Set(catalogFamilies.map(family => family.theme))];
  return contents.flatMap(content =>
    themes.flatMap(theme =>
      catalogFamilies.filter(family => family.contentType === content && (theme === "" || family.theme === theme)).length === count ? [{ content, theme }] : []
    )
  );
}

check(run, "CAT-01", "l'h1 è «Quali dati pubblica il MEF?»; la pagina non sta nei gruppi del menu e ci si arriva dal piè di pagina", async ({ open }) => {
  const page = await open(CATALOG, { width: 1280, height: 900 });
  assert.equal((await firstScreen(page)).h1, "Quali dati pubblica il MEF?");
  const inGroups = await page.locator("#primary-nav .nav-group-links a").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
  assert.ok(inGroups.length >= 13, `${inGroups.length} pagine nei gruppi del menu`);
  assert.ok(!inGroups.includes("/catalogo"), "/catalogo non è in un gruppo del menu");
  const footerLinks = await page.locator("footer[data-footer] a").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
  assert.ok(footerLinks.includes("/catalogo"), "il piè di pagina ha «Catalogo dei dati»");
  const other = await open("/pensioni");
  assert.ok((await other.locator('footer[data-footer] a[href="/catalogo"]').count()) >= 1, "anche le altre pagine rimandano al catalogo dal piè di pagina");
  await other.locator('footer[data-footer] a[href="/catalogo"]').first().click();
  await other.waitForURL(url => url.pathname === "/catalogo");
});

check(run, "CAT-02", "sotto il titolo i conteggi dello snapshot e la frase che spiega la famiglia", async ({ open }) => {
  const page = await open(CATALOG);
  assert.equal(italianNumber(await textOf(page, "#dataset-count")), catalog.stats.totalDatasets);
  assert.equal(italianNumber(await textOf(page, "#family-count")), catalog.stats.totalFamilies);
  assert.equal(italianNumber(await textOf(page, "#theme-count")), catalog.stats.themes.length);
  const proof = await textOf(page, ".hero-proof");
  assert.match(proof, /pubblicazioni del Ministero dell’Economia e delle Finanze \(MEF\)/);
  assert.match(proof, /famiglie di dati/);
  assert.match(proof, /temi/);
  const sentence = await textOf(page, ".catalog-section .section-heading > p");
  // La frase apre con la risposta in cifre (AGENTS.md p.1, D33): la quota delle pubblicazioni sui
  // conti dello Stato, ricalcolata qui dai temi dello snapshot come fa leads.ts.
  const stateCount = catalog.stats.themes.filter(theme => STATE_THEMES.includes(theme.name)).reduce((sum, theme) => sum + theme.count, 0);
  const stateShare = Math.round((stateCount / catalog.stats.totalDatasets) * 100);
  const answer = await textOf(page, "#catalog-answer");
  assert.ok(answer.includes(`${stateShare}%`), `la risposta dice il ${stateShare}%: ${answer}`);
  assert.ok(sentence.startsWith(answer), "la risposta apre la frase");
  assert.match(sentence, /\. Una famiglia raccoglie le pubblicazioni che il MEF ripete/);
  assert.match(sentence, /le famiglie e le etichette di contenuto e di copertura le aggiunge il portale/);
  const proofBox = await boxOf(page.locator(".hero-proof"));
  const heading = await boxOf(page.locator("h1"));
  assert.ok(proofBox.top >= heading.bottom - 1, "i conteggi stanno subito sotto il titolo");
});

check(run, "CAT-03", "a 390×844 titolo, conteggi e frase prima della ricerca; i filtri sono chiusi", async ({ open }) => {
  const page = await open(CATALOG, { width: 390, height: 844 });
  await scrollToTop(page);
  const search = await boxOf(page.locator("#search"));
  for (const selector of ["h1", ".hero-proof", ".catalog-section .section-heading > p"]) {
    const box = await boxOf(page.locator(selector));
    assert.ok(box.bottom <= search.top + 1, `${selector} finisce a ${Math.round(box.bottom)} px, la ricerca parte a ${Math.round(search.top)} px`);
    assert.ok(box.bottom <= 844, `${selector} sta nella prima schermata`);
  }
  assert.equal(await page.locator("details.catalog-filters").evaluate(element => element instanceof HTMLDetailsElement && element.open), false);
  for (const selector of ["#theme-strip", "#content-filter", "#theme-filter", "#cadence-filter"])
    assert.ok(!(await isShown(page.locator(selector))), `${selector} è chiuso`);
});

check(run, "CAT-04", "scrivere nella ricerca filtra le schede e la riga dei risultati dice quante sono, concordata", async ({ open }) => {
  const page = await open(CATALOG, { width: 390 });
  assert.equal(await resultTotal(page), catalog.stats.totalFamilies);
  await page.locator("#search").fill("rendiconto");
  await settle(page);
  const total = await resultTotal(page);
  assert.ok(total > 0 && total < catalog.stats.totalFamilies, `${total} risultati per «rendiconto»`);
  assert.equal(await shownCards(page), Math.min(12, total));
  assert.equal(await resultLabel(page), "famiglie");
  // Un solo risultato: la scritta va al singolare.
  const single = must(filterCombos(1)[0], "una combinazione con una sola famiglia");
  await page.locator("#search").fill("");
  await pickFilter(page, "#content-filter", single.content);
  if (single.theme !== "") await pickFilter(page, "#theme-filter", single.theme);
  assert.equal(await resultTotal(page), 1);
  assert.equal(await resultLabel(page), "famiglia");
  assert.equal(await shownCards(page), 1);
});

check(run, "CAT-05", "cercare una parola che non c'è dà «Nessuna pubblicazione trovata» con il suggerimento", async ({ open }) => {
  const page = await open(CATALOG, { width: 390 });
  await page.locator("#search").fill("zzzqqqxxx");
  await settle(page);
  const empty = page.locator("#empty-state");
  assert.ok(await isShown(empty));
  assert.match(await textOf(page, "#empty-state h3"), /^Nessuna pubblicazione trovata$/);
  assert.match(await textOf(page, "#empty-state p"), /Prova una parola più generale o rimuovi uno dei filtri/);
  assert.equal(await shownCards(page), 0);
  assert.equal(await resultTotal(page), 0);
});

toConfirm(run, "CAT-06", "⌘K o Ctrl+K porta il fuoco nella ricerca", async ({ open, observe }) => {
  const page = await open(CATALOG, { width: 1280, height: 900 });
  for (const combo of ["Control+k", "Meta+k"]) {
    await page.locator("h1").click();
    await page.keyboard.press(combo);
    const focused = await page.evaluate(() => document.activeElement?.id ?? "");
    observe(`fuoco dopo ${combo}`, focused);
  }
  await page.locator("h1").click();
  await page.keyboard.press("Control+k");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "search");
});

check(run, "CAT-07", "pillole, contenuto, tema MEF e copertura filtrano i risultati come lo snapshot", async ({ open }) => {
  const page = await open(CATALOG, { width: 1280, height: 900 });
  await openFilters(page);
  const topTheme = must(catalog.stats.themes[0], "primo tema").name;
  await page.locator(".theme-pill").first().click();
  await settle(page);
  assert.equal(await resultTotal(page), catalogFamilies.filter(family => family.theme === topTheme).length, "la pillola del primo tema");
  assert.equal(await page.locator("#theme-filter").inputValue(), topTheme, "la pillola sceglie anche il menu del tema");
  await page.locator("#reset-filters").click();
  const content = must(catalog.stats.contentTypes[1], "secondo contenuto").name;
  await pickFilter(page, "#content-filter", content);
  assert.equal(await resultTotal(page), catalogFamilies.filter(family => family.contentType === content).length, "il contenuto");
  await page.locator("#reset-filters").click();
  const theme = must(catalog.stats.themes[2], "terzo tema").name;
  await pickFilter(page, "#theme-filter", theme);
  assert.equal(await resultTotal(page), catalogFamilies.filter(family => family.theme === theme).length, "il tema MEF");
  await page.locator("#reset-filters").click();
  await pickFilter(page, "#cadence-filter", "Mensile");
  assert.equal(await resultTotal(page), catalogFamilies.filter(family => family.cadences.includes("Mensile")).length, "la copertura «Mensile»");
});

check(run, "CAT-08", "«Azzera filtri» svuota ricerca e filtri e riporta tutti i risultati", async ({ open }) => {
  const page = await open(CATALOG, { width: 390 });
  await page.locator("#search").fill("rendiconto");
  await pickFilter(page, "#content-filter", must(catalog.stats.contentTypes[0], "contenuto").name);
  await pickFilter(page, "#cadence-filter", "Annuale");
  assert.ok((await resultTotal(page)) < catalog.stats.totalFamilies);
  await page.locator("#reset-filters").click();
  await settle(page);
  assert.equal(await page.locator("#search").inputValue(), "");
  for (const id of ["#content-filter", "#theme-filter", "#cadence-filter"]) assert.equal(await page.locator(id).inputValue(), "", `${id} si svuota`);
  assert.equal(await resultTotal(page), catalog.stats.totalFamilies);
});

check(run, "CAT-09", "«Pubblicazioni» e «Famiglie» cambiano livello: conteggi, etichette e aria-pressed seguono", async ({ open }) => {
  const page = await open(CATALOG, { width: 390 });
  const families = page.locator('[data-mode="families"]');
  const datasets = page.locator('[data-mode="datasets"]');
  assert.equal(await families.getAttribute("aria-pressed"), "true");
  assert.equal(await resultLabel(page), "famiglie");
  await datasets.click();
  await settle(page);
  assert.equal(await datasets.getAttribute("aria-pressed"), "true");
  assert.equal(await families.getAttribute("aria-pressed"), "false");
  assert.equal(await resultTotal(page), catalog.stats.totalDatasets);
  assert.equal(await resultLabel(page), "pubblicazioni");
  assert.match(await textOf(page, "#dataset-grid .dataset-card h3"), /./);
  assert.ok((await page.locator("#dataset-grid .family-card").count()) === 0, "le schede sono quelle delle pubblicazioni");
  await families.click();
  await settle(page);
  assert.equal(await families.getAttribute("aria-pressed"), "true");
  assert.equal(await resultTotal(page), catalog.stats.totalFamilies);
  assert.equal(await resultLabel(page), "famiglie");
});

check(run, "CAT-10", "«Famiglie e pubblicazioni: cosa cambia» spiega i due livelli", async ({ open }) => {
  const page = await open(CATALOG, { width: 390 });
  const details = page.locator("details.view-switch-note");
  assert.equal(await toggleSummary(details), true);
  const text = await textOf(page, "details.view-switch-note p");
  assert.match(text, /Famiglie:/);
  assert.match(text, /Pubblicazioni:/);
  assert.ok(await isShown(details.locator("p")));
});

toConfirm(
  run,
  "CAT-11",
  "la scheda di famiglia apre una finestra col dettaglio; una pubblicazione apre la sua scheda; × o Esc la chiudono",
  async ({ open, observe }) => {
    const page = await open(CATALOG, { width: 1280, height: 900 });
    const dialog = page.locator("#dataset-dialog");
    const isOpen = (): Promise<boolean> => dialog.evaluate(element => element instanceof HTMLDialogElement && element.open);
    await page.locator("[data-family-id]").first().click();
    assert.equal(await isOpen(), true, "la finestra si apre");
    assert.ok((await dialog.locator("h2").innerText()).length > 0, "titolo del MEF");
    assert.ok((await dialog.locator(".dialog-description").innerText()).length > 0, "descrizione del MEF");
    // Le pubblicazioni della famiglia arrivano dopo, da catalog.json: la finestra intanto lo dice.
    await dialog.locator("[data-dialog-dataset]").first().waitFor();
    assert.ok((await dialog.locator("[data-dialog-dataset]").count()) >= 1, "le pubblicazioni della famiglia");
    await dialog.locator("[data-dialog-dataset]").first().click();
    await dialog.locator(".resource-list li").first().waitFor();
    assert.ok((await dialog.locator(".resource-list li").count()) >= 1, "i file della pubblicazione");
    await page.keyboard.press("Escape");
    observe("aperta dopo Esc", await isOpen());
    observe("fuoco dopo Esc", await page.evaluate(() => `${document.activeElement?.tagName}.${document.activeElement?.className}`));
    assert.equal(await isOpen(), false, "Esc chiude la finestra");
    await page.locator("[data-family-id]").first().click();
    await dialog.locator(".dialog-close").click();
    observe("aperta dopo la ×", await isOpen());
    assert.equal(await isOpen(), false, "la × chiude la finestra");
    await page.locator('[data-mode="datasets"]').click();
    await page.locator("[data-dataset-id]").first().click();
    assert.equal(await isOpen(), true, "«Apri la scheda ↗» apre la finestra");
  }
);

for (const width of [390, 1280]) {
  check(run, "CAT-12", `a ${width} px «Mostra altre …»: con una sola scheda rimasta il pulsante è al singolare`, async ({ open }) => {
    const page = await open(CATALOG, { width, height: width === 390 ? 844 : 900 });
    const more = page.locator("#load-more");
    const size = width >= 1050 ? 24 : 12;
    assert.equal(await more.innerText(), `Mostra altre ${size} famiglie`);
    // Nessuna combinazione di filtri dà 25 famiglie: il singolare si prova solo con la pagina da 12.
    if (size !== 12) return;
    const combo = must(filterCombos(size + 1)[0], `una combinazione con ${size + 1} famiglie`);
    await pickFilter(page, "#content-filter", combo.content);
    if (combo.theme !== "") await pickFilter(page, "#theme-filter", combo.theme);
    assert.equal(await resultTotal(page), size + 1);
    assert.equal(await textOf(page, "#result-count"), `${size} di ${size + 1}`);
    assert.equal(await more.innerText(), "Mostra un’altra famiglia");
    await more.click();
    await settle(page);
    assert.equal(await shownCards(page), size + 1, "arriva l'ultima scheda");
    assert.ok(!(await isShown(more)), "il pulsante sparisce");
  });
}

check(run, "CAT-13", "/catalogo#atlante apre «Le schede dei dieci sistemi» e ci porta; il link del piè di pagina lo riapre", async ({ open }) => {
  const page = await open("/catalogo#atlante", { width: 390 });
  const details = page.locator("details.page-detail");
  await settleScroll(page);
  assert.equal(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open), true, "il dettaglio si apre da solo");
  assert.ok((await page.locator("#atlas-grid .atlas-card").count()) >= 10, "le schede dell'atlante ci sono");
  const section = await boxOf(page.locator("#atlante"));
  assert.ok(section.top < 300 && section.bottom > 0, `la sezione è in vista (bordo superiore a ${Math.round(section.top)} px)`);
  assert.equal(await toggleSummary(details), false, "richiuso a mano");
  await page.locator('footer[data-footer] a[href="/catalogo#atlante"]').first().click();
  await settle(page);
  assert.equal(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open), true, "il link del piè di pagina lo riapre");
});

check(run, "CAT-14", "/catalogo#copertura porta alla sezione della copertura, anche dal piè di pagina", async ({ open }) => {
  const page = await open("/catalogo#copertura", { width: 390 });
  await settleScroll(page);
  assert.ok((await scrollY(page)) > 500, "la pagina è scesa");
  const section = await boxOf(page.locator("#copertura"));
  assert.ok(section.top >= -2 && section.top < 300, `la sezione è in cima alla finestra (bordo superiore a ${Math.round(section.top)} px)`);
  assert.match(await textOf(page, "#copertura h2"), /Quali domande reggono i dati\?/);
  const second = await open(CATALOG, { width: 390 });
  await second.locator('footer[data-footer] a[href="/catalogo#copertura"]').first().click();
  await settleScroll(second);
  const again = await boxOf(second.locator("#copertura"));
  assert.ok(again.top >= -2 && again.top < 300, `dal piè di pagina: bordo superiore a ${Math.round(again.top)} px`);
});

check(run, "CAT-15", "nessun contatore non concordato («1 pubblicazioni», «1 famiglie»)", async ({ open }) => {
  const page = await open(CATALOG, { width: 390 });
  const bad = /(?<![\d.,])1 (pubblicazioni|famiglie)\b/;
  const single = must(filterCombos(1)[0], "una famiglia sola");
  assert.ok(!bad.test(await textOf(page, "main")));
  await pickFilter(page, "#content-filter", single.content);
  if (single.theme !== "") await pickFilter(page, "#theme-filter", single.theme);
  assert.equal(await resultLabel(page), "famiglia");
  assert.ok(!bad.test(await textOf(page, "main")), "con un solo risultato");
  const counts = await page.locator("#dataset-grid .edition-count").allInnerTexts();
  assert.ok(
    counts.every(text => !bad.test(plain(text))),
    `contatori delle schede: ${counts.join(", ")}`
  );
  await page.locator("#reset-filters").click();
  await page.locator('[data-mode="datasets"]').click();
  await page.locator("#search").fill("zzzqqq");
  assert.ok(!bad.test(await textOf(page, "main")));
  // Le famiglie con una sola pubblicazione dicono «1 pubblicazione».
  const oneEdition = catalogFamilies.find(family => family.datasetCount === 1);
  if (oneEdition !== undefined) {
    await page.locator("#reset-filters").click();
    await page.locator('[data-mode="families"]').click();
    await page.locator("#search").fill(oneEdition.title);
    await settle(page);
    const labels = (await page.locator("#dataset-grid .edition-count").allInnerTexts()).map(plain);
    assert.ok(labels.includes("1 pubblicazione"), `etichette: ${labels.join(", ")}`);
  }
});

check(run, "CAT-16", "i filtri non sono aperti nella prima schermata del telefono", async ({ open }) => {
  const page = await open(CATALOG, { width: 390, height: 844 });
  await scrollToTop(page);
  assert.equal(await page.locator("details.catalog-filters").evaluate(element => element instanceof HTMLDetailsElement && element.open), false);
  const hidden = await page
    .locator(".catalog-filter-grid, #theme-strip")
    .evaluateAll(nodes => nodes.map(node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true })));
  assert.deepEqual(hidden, [false, false]);
});

check(run, "CAT-17", "su /en/catalogo «Monthly» dà lo stesso numero di famiglie di «Mensile» su /catalogo", async ({ open }) => {
  const italian = await open(CATALOG, { width: 1280, height: 900 });
  await pickFilter(italian, "#cadence-filter", "Mensile");
  const expected = await resultTotal(italian);
  assert.equal(expected, catalogFamilies.filter(family => family.cadences.includes("Mensile")).length);
  const english = await open(CATALOG, { width: 1280, height: 900, lang: "en" });
  await openFilters(english);
  await english.locator("#cadence-filter").selectOption({ label: "Monthly" });
  await settle(english);
  assert.equal(await resultTotal(english), expected, "stesso numero di famiglie nelle due lingue");
});

// ═══ /vocabolario (VOC) ══════════════════════════════════════════════════════════════════════

const VOCABULARY = "/vocabolario";
type ExampleKind = "inflation" | "irpef" | "median" | "collection";
const EXAMPLE_KINDS: readonly ExampleKind[] = ["inflation", "irpef", "median", "collection"];
// Le quattro parole con un esempio, per ancora (dal registro in src/site/vocabolario.ts).
const EXAMPLE_ANCHORS: Readonly<Record<ExampleKind, string>> = { inflation: "inflazione", irpef: "irpef", median: "mediana", collection: "versato" };
const EXAMPLE_FILES: Readonly<Record<ExampleKind, string>> = {
  inflation: "/data/inflation.json",
  irpef: "",
  median: "/data/wealth.json",
  collection: "/data/analyses.json"
};
const VOCABULARY_GROUPS: readonly string[] = ["Il bilancio dello Stato", "Le tasse", "Debito, prezzi e lavoro", "Le famiglie"];
const OFFICIAL_HOSTS: readonly string[] = [
  "rgs.mef.gov.it",
  "normattiva.it",
  "agenziaentrate.gov.it",
  "ec.europa.eu",
  "istat.it",
  "bancaditalia.it",
  "politichecoesione.governo.it"
];

// Le richieste di rete della pagina dall'apertura: il percorso di ognuna.
function recordRequests(requests: string[]): (page: Page) => Promise<void> {
  return page => {
    page.on("request", (request: Request) => {
      requests.push(new URL(request.url()).pathname);
    });
    return Promise.resolve();
  };
}

// Le voci sono già nell'HTML, ma il modulo che apre gli esempi si monta dopo il caricamento
// (app.ts lo importa a parte). Il gestore del click è sincrono: se dopo il click aria-expanded è
// ancora "false", il gestore non c'era ancora, e si riprova. Il controllo dello stato prima di ogni
// click impedisce di richiudere un esempio appena aperto.
async function pressExampleUntilOpen(page: Page, kind: ExampleKind): Promise<void> {
  const button = page.locator(`[data-example="${kind}"]`);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if ((await button.getAttribute("aria-expanded")) === "true") return;
    await button.click();
    if ((await button.getAttribute("aria-expanded")) === "true") return;
    await page.waitForTimeout(100);
  }
  throw new E2EError(`«Guarda con un esempio» (${kind}) non si apre: il modulo del vocabolario non risponde`);
}

async function openExample(page: Page, kind: ExampleKind): Promise<void> {
  await pressExampleUntilOpen(page, kind);
  await page.locator(`[data-example-panel="${kind}"] [data-example-range]`).waitFor();
  await settle(page);
}

async function setExampleRange(page: Page, kind: ExampleKind, value: number): Promise<void> {
  await page.locator(`[data-example-range="${kind}"]`).evaluate((element, next) => {
    if (!(element instanceof HTMLInputElement)) throw new Error("il cursore non è un input");
    element.value = String(next);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }, value);
  await page.waitForTimeout(50);
}

async function rangeBounds(page: Page, kind: ExampleKind): Promise<{ readonly min: number; readonly max: number; readonly value: number }> {
  return page.locator(`[data-example-range="${kind}"]`).evaluate(element => {
    if (!(element instanceof HTMLInputElement)) throw new Error("il cursore non è un input");
    return { min: Number(element.min), max: Number(element.max), value: Number(element.value) };
  });
}

async function exampleText(page: Page, kind: ExampleKind): Promise<string> {
  return textOf(page, `[data-example-panel="${kind}"]`);
}

// La cifra grande dell'esempio: «≈ 143,2 €», «7.100 €», «98,5 €».
async function exampleFigure(page: Page, kind: ExampleKind): Promise<number> {
  return italianNumber(await textOf(page, `[data-example-panel="${kind}"] .vocabulary-answer b`));
}

// Un solo test per il codice: dentro, ogni pagina nelle due lingue, con e senza JavaScript (anche la
// copia statica del piè di pagina di /viaggio-di-un-euro, che il link «Vocabolario» non l'aveva), e
// l'h1 e il menu della pagina stessa.
check(
  run,
  "VOC-01",
  "l'h1 è «Che cosa vuol dire?», non è nel menu, e il link «Vocabolario» sta nel piè di pagina di ogni pagina, anche statico",
  async ({ open }) => {
    for (const lang of LANGS_BOTH) {
      const page = await open(VOCABULARY, { lang, width: 1280, height: 900 });
      const expected = lang === "it" ? "Che cosa vuol dire?" : "What does it mean?";
      assert.equal((await firstScreen(page)).h1, expected);
      const groupLinks = await page.locator("#primary-nav .nav-group-links a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
      assert.ok(!groupLinks.some(href => href.includes("vocabolario")), "il vocabolario non è nei gruppi del menu");
      const tax = await open("/le-mie-tasse", { lang });
      const hrefs = await tax.locator('a[href*="vocabolario#"]').evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
      assert.ok(hrefs.length >= 2, "le parole collegate di /le-mie-tasse");
    }
    const missing: string[] = [];
    for (const lang of LANGS_BOTH) {
      for (const entry of SITE_PAGES) {
        for (const javaScript of [true, false]) {
          const page = await open(entry.path, { lang, javaScript });
          const links = await page.locator("footer a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
          const wanted = lang === "it" ? "/vocabolario" : "/en/vocabolario";
          if (!links.includes(wanted)) missing.push(`${lang} ${entry.path} ${javaScript ? "disegnato" : "statico"}`);
        }
      }
    }
    assert.deepEqual(missing, [], "pagine senza il link «Vocabolario» nel piè di pagina");
  }
);

check(run, "VOC-02", "la prima frase dice quante parole ci sono e quante hanno un esempio (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(VOCABULARY, { lang });
    const words = await page.locator(".vocabulary-entry").count();
    const examples = await page.locator("[data-example]").count();
    assert.equal(words, 23);
    assert.equal(examples, 4);
    const lead = await textOf(page, "[data-vocabulary-lead]");
    assert.deepEqual(numbersIn(lead), [words, examples], `${lang}: ${lead}`);
  }
});

check(run, "VOC-03", "all'apertura nessuno snapshot viene scaricato", async ({ open }) => {
  for (const anchor of ["", "#versato"]) {
    const requests: string[] = [];
    await open(`${VOCABULARY}${anchor}`, { prepare: recordRequests(requests) });
    const data = requests.filter(path => path.startsWith("/data/"));
    assert.deepEqual(data, [], `snapshot scaricati all'apertura di ${VOCABULARY}${anchor}`);
  }
});

check(run, "VOC-04", "l'indice in cima: pillole alte 44 px, per gruppo, che sul telefono vanno a capo", async ({ open }) => {
  const page = await open(VOCABULARY, { width: 390 });
  const pills = await page.locator(".vocabulary-index a").evaluateAll(anchors =>
    anchors.map(anchor => {
      const rect = anchor.getBoundingClientRect();
      return {
        text: anchor.textContent,
        href: anchor.getAttribute("href") ?? "",
        width: rect.width,
        height: rect.height,
        top: Math.round(rect.top + window.scrollY)
      };
    })
  );
  assert.equal(pills.length, 23);
  for (const pill of pills) {
    assert.ok(pill.height >= 44 && pill.width >= 44, `«${pill.text}» misura ${Math.round(pill.width)}×${Math.round(pill.height)} px`);
  }
  assert.ok(new Set(pills.map(pill => pill.top)).size >= 8, "le pillole vanno a capo su più righe");
  const groups = await page.locator(".vocabulary-index-group > p").allInnerTexts();
  assert.deepEqual(groups.map(plain), VOCABULARY_GROUPS);
  const wide = await open(VOCABULARY, { width: 1280, height: 900 });
  const overflow = await horizontalOverflow(wide);
  assert.equal(overflow.overflows, false);
});

check(run, "VOC-05", "le parole nell'ordine in cui le incontra un lettore: bilancio, tasse, debito, famiglie", async ({ open }) => {
  const page = await open(VOCABULARY);
  const headings = await page.locator(".vocabulary-group h2").allInnerTexts();
  assert.deepEqual(headings.map(plain), VOCABULARY_GROUPS);
  const order = await page
    .locator(".vocabulary-group")
    .evaluateAll(groups => groups.map(group => [...group.querySelectorAll(".vocabulary-entry")].map(entry => entry.id)));
  assert.deepEqual(
    order.map(group => group.length),
    [8, 5, 6, 4]
  );
  assert.equal(order.flat().length, 23);
  assert.deepEqual(order[0]?.slice(0, 2), ["previsione-definitiva", "saldo-netto-da-finanziare"]);
  assert.equal(order[1]?.[0], "irpef");
  assert.equal(order[3]?.at(-1), "ricchezza-netta");
});

check(
  run,
  "VOC-06",
  "ogni voce: al massimo due frasi, «Sul sito:» con le pagine; in inglese, accanto alla parola, il nome italiano delle fonti",
  async ({ open }) => {
    for (const lang of LANGS_BOTH) {
      const page = await open(VOCABULARY, { lang });
      const entries = await page.locator(".vocabulary-entry").evaluateAll(nodes =>
        nodes.map(node => ({
          id: node.id,
          term: node.querySelector("h3")?.textContent ?? "",
          official: node.querySelector(".vocabulary-official")?.textContent ?? "",
          officialLang: node.querySelector(".vocabulary-official [lang]")?.getAttribute("lang") ?? "",
          where: node.querySelector(".vocabulary-where")?.textContent ?? "",
          links: node.querySelectorAll(".vocabulary-where a").length
        }))
      );
      assert.equal(entries.length, 23);
      for (const entry of entries) {
        assert.ok(entry.links >= 1, `${lang} «${entry.term}»: nessuna pagina in «Sul sito»`);
        assert.match(plain(entry.where), lang === "it" ? /^Sul sito:/ : /^On this site:/);
      }
      const withOfficial = entries.filter(entry => entry.official !== "");
      if (lang === "en") {
        assert.ok(withOfficial.length >= 15, `in inglese ${withOfficial.length} voci col nome italiano`);
        assert.ok(
          withOfficial.every(entry => entry.officialLang === "it"),
          "il nome delle fonti è marcato lang=it"
        );
      } else assert.ok(withOfficial.length >= 5, "anche in italiano, dove il nome ufficiale è diverso");
    }
  }
);

check(run, "VOC-07", "una pillola dell'indice porta alla parola (#parola)", async ({ open }) => {
  const page = await open(VOCABULARY, { width: 390 });
  for (const id of ["decile", "pagato", "irpef"]) {
    await scrollToTop(page);
    await page.locator(`.vocabulary-index a[href="#${id}"]`).click();
    await page.waitForURL(url => url.hash === `#${id}`);
    await settleScroll(page);
    const box = await boxOf(page.locator(`#${id}`));
    assert.ok(box.top >= -2 && box.top < 250, `#${id} arriva a ${Math.round(box.top)} px dal bordo`);
  }
});

check(run, "VOC-08", "/vocabolario#parola porta alla parola e nessun esempio si apre da solo", async ({ open }) => {
  for (const id of ["mediana", "decile", "inflazione"]) {
    const page = await open(`${VOCABULARY}#${id}`, { width: 390 });
    await settleScroll(page);
    const box = await boxOf(page.locator(`#${id}`));
    assert.ok(box.top >= -2 && box.top < 250, `#${id} arriva a ${Math.round(box.top)} px dal bordo`);
    const expanded = await page.locator("[data-example]").evaluateAll(buttons => buttons.map(button => button.getAttribute("aria-expanded")));
    assert.deepEqual(expanded, ["false", "false", "false", "false"]);
  }
});

check(run, "VOC-09", "«Guarda con un esempio» apre solo adesso l'esempio e scarica solo il suo snapshot", async ({ open }) => {
  for (const kind of EXAMPLE_KINDS) {
    const requests: string[] = [];
    const page = await open(VOCABULARY, { prepare: recordRequests(requests) });
    const button = page.locator(`[data-example="${kind}"]`);
    const panel = page.locator(`[data-example-panel="${kind}"]`);
    assert.ok(!(await isShown(panel)), "chiuso all'arrivo");
    const before = requests.length;
    assert.equal(await button.innerText(), "Guarda con un esempio");
    await openExample(page, kind);
    assert.equal(await button.getAttribute("aria-expanded"), "true");
    assert.equal(await button.innerText(), "Chiudi l’esempio", "il pulsante dice come chiuderlo");
    assert.ok(await isShown(panel));
    const data = requests.slice(before).filter(path => path.startsWith("/data/"));
    const file = EXAMPLE_FILES[kind];
    assert.deepEqual(data, file === "" ? [] : [file], `snapshot scaricati per «${kind}»`);
  }
});

check(run, "VOC-10", "inflazione: il cursore dell'anno dà quanti euro servono oggi per 100 €, come «Rivalutato a oggi»", async ({ open }) => {
  const page = await open(VOCABULARY);
  await openExample(page, "inflation");
  const bounds = await rangeBounds(page, "inflation");
  const latest = must(inflation.index[String(inflation.latestYear)], "indice dell'ultimo anno");
  for (const year of [bounds.min, Math.round((bounds.min + bounds.max) / 2), bounds.value, bounds.max]) {
    await setExampleRange(page, "inflation", year);
    const expected = (100 * latest) / must(inflation.index[String(year)], `indice del ${year}`);
    assert.equal(await exampleFigure(page, "inflation"), Math.round(expected * 10) / 10, `${year}: ${await exampleText(page, "inflation")}`);
    assert.ok((await exampleText(page, "inflation")).includes(`nel ${year} costava 100 €`));
  }
  const note = await exampleText(page, "inflation");
  assert.match(note, /Calcolo del portale sull’indice ISTAT/);
  assert.match(note, /Rivalutato a oggi/);
});

check(
  run,
  "VOC-11",
  "IRPEF: il cursore del reddito divide fra gli scaglioni, stima del portale; a 30.000 € l'IRPEF è 7.100 €, come su /le-mie-tasse",
  async ({ open }) => {
    const page = await open(VOCABULARY);
    await openExample(page, "irpef");
    assert.equal((await rangeBounds(page, "irpef")).value, 30_000, "il cursore parte da 30.000 €");
    for (const value of [0, 12_000, 28_000, 30_000, 50_000, 74_000, 100_000]) {
      await setExampleRange(page, "irpef", value);
      const text = await exampleText(page, "irpef");
      assert.equal(await exampleFigure(page, "irpef"), Math.round(estimateIrpef(value)), `${value} €: ${text}`);
      if (value > 0) assert.match(text, /Aliquota marginale \d+%.*Aliquota media [\d,]+%/);
    }
    const note = await exampleText(page, "irpef");
    assert.match(note, /Stima del portale/);
    assert.match(note, /senza detrazioni, addizionali o bonus/);
    await setExampleRange(page, "irpef", 30_000);
    assert.equal(await exampleFigure(page, "irpef"), 7100);
    const tax = await open("/le-mie-tasse");
    assert.equal(await receiptTotal(tax), 7100, "su /le-mie-tasse, con 30.000 €, la stessa IRPEF");
  }
);

check(
  run,
  "VOC-12",
  "mediana: media e mediana della Banca d'Italia anno per anno; la quota sotto la media è un intervallo fra due soglie",
  async ({ open }) => {
    const page = await open(VOCABULARY);
    await openExample(page, "median");
    const bounds = await rangeBounds(page, "median");
    const years = wealth.series.filter(row => row.meanWealth !== null && row.medianWealth !== null);
    for (const year of [bounds.min, bounds.max]) {
      const row = must(
        years.find(item => item.year === year),
        `riga del ${year}`
      );
      await setExampleRange(page, "median", year);
      const text = await exampleText(page, "median");
      assert.equal(await exampleFigure(page, "median"), Math.round(must(row.medianWealth, "mediana")), `${year}: ${text}`);
      assert.ok(text.includes(integerFormat.format(Math.round(must(row.meanWealth, "media")))), `${year}: la media`);
      const thresholds = wealth.thresholds.find(item => item.year === year);
      if (thresholds === undefined) continue;
      const points = [
        [20, thresholds.p20],
        [40, thresholds.p40],
        [50, thresholds.p50],
        [60, thresholds.p60],
        [70, thresholds.p70],
        [80, thresholds.p80],
        [90, thresholds.p90]
      ] as const;
      const mean = must(row.meanWealth, "media");
      const below = points.filter(([, value]) => value <= mean).at(-1);
      const above = points.find(([, value]) => value > mean);
      const phrase = must(
        /(Fra .+ e .+|Oltre .+|Al massimo .+) delle famiglie possiede meno della media/.exec(text),
        `${year}: la frase sulla quota sotto la media`
      );
      const found = percentsIn(must(phrase[1], "frase"));
      const expected =
        below !== undefined && above !== undefined ? [below[0], above[0]] : below !== undefined ? [below[0]] : above !== undefined ? [above[0]] : [];
      assert.deepEqual(found, expected, `${year}: «${phrase[0]}»`);
    }
    assert.match(await exampleText(page, "median"), /sono calcoli del portale/);
  }
);

check(run, "VOC-13", "versato: accertato, riscosso e versato ogni 100 €, con le stesse somme di /previsto-e-speso", async ({ open }) => {
  const page = await open(VOCABULARY);
  await openExample(page, "collection");
  const rows = [...analyses.revenueCollection].sort((a, b) => a.year - b.year);
  const bounds = await rangeBounds(page, "collection");
  for (const year of [bounds.min, bounds.value, bounds.max]) {
    const row = must(
      rows.find(item => item.year === year),
      `riga del ${year}`
    );
    const totals = revenueCollectionTotals(row);
    await setExampleRange(page, "collection", year);
    const text = await exampleText(page, "collection");
    if (totals.assessed <= 0) {
      assert.match(text, /^.*n\.d\./);
      continue;
    }
    // La cifra grande è quella della parola: il versato in Tesoreria ogni 100 € accertati; il
    // riscosso sta nella sua barra, con i suoi miliardi.
    const paid = Math.round((totals.paidToTreasury / totals.assessed) * 1000) / 10;
    const collected = Math.round((totals.collected / totals.assessed) * 1000) / 10;
    assert.equal(await exampleFigure(page, "collection"), paid, `${year}: ${text}`);
    assert.ok(text.includes(`Riscosso ${oneDecimal.format(collected)} € · ${oneDecimal.format(totals.collected / 1e9)} mld €`), `${year}: riscosso`);
    assert.ok(text.includes(`${oneDecimal.format(totals.assessed / 1e9)} mld €`), `${year}: accertato`);
    assert.ok(text.includes(`${oneDecimal.format(totals.paidToTreasury / 1e9)} mld €`), `${year}: versato`);
  }
  // Sull'ultimo anno le somme sono quelle che scrive /previsto-e-speso.
  await setExampleRange(page, "collection", bounds.max);
  const last = must(
    rows.find(item => item.year === bounds.max),
    "ultimo anno"
  );
  const totals = revenueCollectionTotals(last);
  const execution = await open("/previsto-e-speso");
  // Il versato sta in «Metodo e limiti» della scheda delle entrate (D26): si apre prima di leggere.
  await openAllDetails(execution);
  const executionText = plain(await execution.locator("main").innerText());
  assert.ok(executionText.includes(`${oneDecimal.format(totals.assessed / 1e9)} mld €`), "su /previsto-e-speso la stessa somma accertata");
  assert.ok(executionText.includes(`${oneDecimal.format(totals.paidToTreasury / 1e9)} mld €`), "su /previsto-e-speso lo stesso versato");
});

toConfirm(run, "VOC-14", "chiudere un esempio e riaprirlo: resta com'era, col cursore dove il lettore l'aveva lasciato", async ({ open, observe }) => {
  const page = await open(VOCABULARY);
  await openExample(page, "irpef");
  await setExampleRange(page, "irpef", 64_000);
  const before = await exampleText(page, "irpef");
  await page.locator('[data-example="irpef"]').click();
  assert.ok(!(await isShown(page.locator('[data-example-panel="irpef"]'))), "chiuso");
  await page.locator('[data-example="irpef"]').click();
  await settle(page);
  observe("cursore dopo la riapertura", (await rangeBounds(page, "irpef")).value);
  assert.equal((await rangeBounds(page, "irpef")).value, 64_000);
  assert.equal(await exampleText(page, "irpef"), before);
});

toConfirm(run, "VOC-15", "snapshot bloccato: l'esempio dice che i dati non sono arrivati, senza fermare la pagina", async ({ open, observe }) => {
  const page = await open(VOCABULARY, { prepare: target => blockSnapshot(target, "wealth") });
  await pressExampleUntilOpen(page, "median");
  await page.locator('[data-example-panel="median"] .vocabulary-example-status').filter({ hasText: "non disponibile" }).waitFor();
  const message = await exampleText(page, "median");
  observe("frase", message);
  assert.match(message, /Esempio non disponibile/);
  await openExample(page, "irpef");
  assert.ok(await isShown(page.locator('[data-example-panel="irpef"]')), "la pagina continua a funzionare");
});

check(
  run,
  "VOC-16",
  "i collegamenti «Sul sito:» e della nota sul metodo: nessun 404, nella lingua della pagina; fonti su domini ufficiali",
  async ({ open }) => {
    for (const lang of LANGS_BOTH) {
      const page = await open(VOCABULARY, { lang });
      await openExample(page, "collection");
      const origin = new URL(page.url()).origin;
      const prefix = lang === "it" ? "" : "/en";
      const internal = new Set(
        await page
          .locator("#vocabolario-voci a")
          .evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? "").filter(href => href.startsWith("/")))
      );
      const pages = [...internal].filter(href => !href.startsWith("/vocabolario#") && !href.startsWith("/en/vocabolario#"));
      assert.ok(pages.length >= 10, `${lang}: ${pages.length} pagine collegate`);
      for (const href of pages) {
        const path = href.split("#")[0] ?? href;
        if (lang === "it") assert.ok(!href.startsWith("/en/"), `${lang}: ${href} non è italiano`);
        else assert.ok(href.startsWith("/en"), `${lang}: ${href} non è nella lingua della pagina`);
        const response = await page.request.get(`${origin}${path === "/" ? prefix || "/" : path}`);
        assert.equal(response.status(), 200, `${lang}: ${href} risponde ${response.status()}`);
      }
      const external = await page.locator(".vocabulary-method a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
      assert.ok(external.length >= 20, `${lang}: ${external.length} fonti`);
      for (const href of external) {
        const host = new URL(href).hostname;
        assert.ok(
          OFFICIAL_HOSTS.some(allowed => host === allowed || host.endsWith(`.${allowed}`)),
          `${lang}: ${href} non è su un dominio ufficiale`
        );
        assert.equal(new URL(href).protocol, "https:");
      }
    }
  }
);

toConfirm(run, "VOC-17", "da /pensioni, /debito-pubblico e /ricchezza un collegamento al vocabolario per la rivalutazione", async ({ open, observe }) => {
  let missing = 0;
  for (const path of ["/pensioni", "/debito-pubblico", "/ricchezza"]) {
    const page = await open(path);
    const hrefs = await page.locator('main a[href*="vocabolario#"]').evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
    observe(`collegamenti al vocabolario su ${path}`, hrefs);
    if (!hrefs.includes("/vocabolario#rivalutato-a-oggi")) missing += 1;
  }
  assert.equal(missing, 0, `${missing} pagine su 3 senza il collegamento a #rivalutato-a-oggi`);
});

check(run, "VOC-18", "nessun esempio aperto all'arrivo, nemmeno da un'ancora (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    for (const kind of EXAMPLE_KINDS) {
      const page = await open(`${VOCABULARY}#${EXAMPLE_ANCHORS[kind]}`, { lang });
      await settleScroll(page);
      const state = await page.locator("[data-example]").evaluateAll(buttons => buttons.map(button => button.getAttribute("aria-expanded")));
      assert.deepEqual(state, ["false", "false", "false", "false"], `${lang} #${EXAMPLE_ANCHORS[kind]}`);
      const shown = await page.locator("[data-example-panel]").evaluateAll(panels => panels.filter(panel => panel.checkVisibility()).length);
      assert.equal(shown, 0);
    }
  }
});

check(run, "VOC-19", "analyses.json (7 MB) non si scarica prima che il lettore apra l'esempio del versato", async ({ open }) => {
  for (const anchor of ["", "#versato"]) {
    const requests: string[] = [];
    const page = await open(`${VOCABULARY}${anchor}`, { prepare: recordRequests(requests) });
    await openExample(page, "irpef");
    await openExample(page, "inflation");
    await openExample(page, "median");
    await page.waitForTimeout(300);
    assert.ok(!requests.includes("/data/analyses.json"), `analyses.json richiesto prima dell'esempio del versato (${anchor || "senza ancora"})`);
    await openExample(page, "collection");
    assert.ok(requests.includes("/data/analyses.json"), "con l'esempio del versato aperto, analyses.json arriva");
  }
});

check(run, "VOC-20", "nessuna definizione di più di due frasi (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(VOCABULARY, { lang });
    const definitions = await page.locator(".vocabulary-definition").allInnerTexts();
    assert.equal(definitions.length, 23);
    for (const definition of definitions) {
      const sentences = plain(definition)
        .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ý«“"])/)
        .filter(part => part.trim() !== "");
      assert.ok(sentences.length <= 2, `${lang}: ${sentences.length} frasi in «${definition}»`);
    }
  }
});

check(run, "VOC-21", "negli esempi nessun grafico ECharts: barre HTML e un cursore", async ({ open }) => {
  const page = await open(VOCABULARY);
  for (const kind of EXAMPLE_KINDS) await openExample(page, kind);
  for (const kind of EXAMPLE_KINDS) {
    const panel = page.locator(`[data-example-panel="${kind}"]`);
    assert.equal(await panel.locator("canvas, svg, [_echarts_instance_]").count(), 0, `«${kind}» non ha grafici`);
    assert.equal(await panel.locator('input[type="range"]').count(), 1, `«${kind}» ha un cursore`);
    const bars = await panel.locator(".vocabulary-bars, .vocabulary-irpef").count();
    assert.ok(bars >= 1, `«${kind}» ha barre HTML`);
  }
  assert.equal(await page.evaluate(() => document.querySelectorAll("[_echarts_instance_]").length), 0);
});

check(run, "VOC-22", "negli esempi nessuna cifra come «7100 €» senza separatore delle migliaia", async ({ open }) => {
  const page = await open(VOCABULARY);
  for (const kind of EXAMPLE_KINDS) await openExample(page, kind);
  const unseparated = /(?<![\d.,])\d{4,}(?:,\d+)?\s?€/;
  for (const value of [0, 1000, 28_000, 30_000, 50_000, 73_000, 100_000]) {
    await setExampleRange(page, "irpef", value);
    const text = await exampleText(page, "irpef");
    assert.ok(!unseparated.test(text), `${value} €: ${text}`);
  }
  for (const kind of EXAMPLE_KINDS) {
    const bounds = await rangeBounds(page, kind);
    for (const value of [bounds.min, bounds.max]) {
      await setExampleRange(page, kind, value);
      const text = await exampleText(page, kind);
      assert.ok(!unseparated.test(text), `${kind} ${value}: ${text}`);
    }
  }
});

// ═══ /viaggio-di-un-euro (VIA) ═══════════════════════════════════════════════════════════════

const JOURNEY = "/viaggio-di-un-euro";
const CASE_IDS = ["low", "average", "high", "family"] as const;
const journeyYear = euroJourney.coverage.latestYear;

// Le cinque schede sono la scheda condivisa del sito (D26): l'articolo .analysis-playground figlio
// di #viaggio, una volta montato (prima ci sono gli scheletri, con la stessa classe e data-skeleton).
const JOURNEY_CARDS = "#viaggio > article.analysis-playground:not([data-skeleton])";
const JOURNEY_CARD_IDS = ["journey-coins", "journey-carts", "journey-fuel", "journey-history", "journey-savings"] as const;

function card(page: Page, index: number): Locator {
  return page.locator(JOURNEY_CARDS).nth(index);
}

interface AnswerParts {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}

// Le tre parti di una risposta o di una cifra di contorno della scheda condivisa: che cosa misura
// (span), la cifra (b) e la nota (small). Prese una per una, perché innerText del blocco le unisce
// secondo il foglio di stile.
async function answerParts(item: Locator): Promise<AnswerParts> {
  return item.evaluate(element => ({
    label: element.querySelector(":scope > span")?.textContent ?? "",
    value: element.querySelector(":scope > b")?.textContent ?? "",
    note: element.querySelector(":scope > small")?.textContent ?? ""
  }));
}

async function partsOf(page: Page, selector: string): Promise<AnswerParts> {
  const parts = await answerParts(page.locator(selector).first());
  return { label: plain(parts.label), value: plain(parts.value), note: plain(parts.note) };
}

async function chooseCase(page: Page, id: (typeof CASE_IDS)[number]): Promise<void> {
  await page.locator(`button[data-case="${id}"]`).click();
  await settle(page);
}

async function pressedCases(page: Page): Promise<readonly string[]> {
  return page
    .locator("button[data-case]")
    .evaluateAll(buttons => buttons.filter(button => button.getAttribute("aria-pressed") === "true").map(button => button.getAttribute("data-case") ?? ""));
}

// Le monete del primo riquadro per passo: quelle vere (senza le tratteggiate in più).
async function coinCounts(page: Page): Promise<Readonly<Record<string, number>>> {
  const steps = await page.locator("[data-coins] .journey-coin:not(.is-extra)").evaluateAll(coins => coins.map(coin => coin.getAttribute("data-step") ?? ""));
  const counts: Record<string, number> = {};
  for (const step of steps) counts[step] = (counts[step] ?? 0) + 1;
  return counts;
}

async function allText(page: Page): Promise<string> {
  await openAllDetails(page);
  return normalizeText(await page.locator("main").innerText());
}

// L'anno del litro sta nell'etichetta della risposta: «Benzina, 2025: tasse in un litro».
async function fuelYearShown(page: Page): Promise<number> {
  const { label } = await partsOf(page, "[data-fuel-answer] > div");
  return Number(must(/^Benzina, (\d{4}):/.exec(label), `anno nella risposta della benzina: ${label}`)[1]);
}

for (const lang of LANGS_BOTH) {
  check(run, "VIA-01", `l'h1 è la domanda; nel menu la pagina sta nel gruppo «Dove ti collochi?» accanto a Le mie tasse (${lang})`, async ({ open }) => {
    const page = await open(JOURNEY, { lang, width: 1280, height: 900 });
    const expected = lang === "it" ? "Quanto ci costa ogni euro che spendiamo?" : "How much does every euro we spend cost us?";
    const screen = await firstScreen(page);
    assert.equal(screen.h1, screen.menuQuestion, "l'h1 è la domanda del menu");
    if (lang === "it") assert.equal(screen.h1, expected);
    const hrefs = await page.locator("#nav-group-tu a").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
    const prefix = lang === "it" ? "" : "/en";
    const tax = hrefs.indexOf(`${prefix}/le-mie-tasse`);
    const journey = hrefs.indexOf(`${prefix}${JOURNEY}`);
    assert.ok(tax >= 0 && journey >= 0, `nel gruppo: ${hrefs.join(", ")}`);
    assert.equal(Math.abs(tax - journey), 1, "accanto a Le mie tasse");
    const label = await page.locator('.nav-group-toggle[aria-controls="nav-group-tu"] .nav-group-label').innerText();
    assert.equal(plain(label), lang === "it" ? "Dove ti collochi?" : plain(label));
  });
}

check(
  run,
  "VIA-02",
  "la prima frase: per lo stipendio medio, di 100 € di costo del lavoro quanti arrivano nel carrello e dove vanno gli altri",
  async ({ open }) => {
    const page = await open(JOURNEY);
    const sentence = await textOf(page, "[data-euro-lead]");
    // La risposta apre la frase, in grassetto (D33: scritta nell'HTML); poi dove vanno gli altri e
    // che cos'è lo stipendio medio.
    const found = must(
      /^Di 100 euro che costa il lavoro di chi guadagna lo stipendio medio, nel carrello ne arrivano (\d+)\. Gli altri (\d+) vanno in contributi, imposte sul reddito, IVA e accise\. Lo stipendio medio è di ([\d.]+) € lordi l’anno nel (\d{4}): .+\.$/.exec(
        sentence
      ),
      `frase: ${sentence}`
    );
    assert.match(
      await textOf(page, '[data-euro-lead] [data-lead="euro-journey"]'),
      /^Di 100 euro .+ nel carrello ne arrivano \d+\.$/,
      "la risposta apre la frase"
    );
    assert.equal(Number(found[4]), journeyYear);
    const goods = Number(found[1]);
    assert.equal(goods + Number(found[2]), 100);
    assert.equal((await coinCounts(page))["goods"], goods, "le monete nel carrello sono quelle della frase");
    assert.ok(italianNumber(must(found[3], "stipendio lordo")) > 10_000);
  }
);

check(run, "VIA-03", "il lettore non scrive nulla: un'unità sola, un comando solo («Chi lavora»), l'ultimo anno pubblicato", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(JOURNEY, { lang });
    await openAllDetails(page);
    assert.equal(await page.locator("main input, main textarea, main select, main form").count(), 0, `${lang}: campi o moduli`);
    assert.equal(await page.locator("#viaggio .journey-choices").count(), 1, "un solo gruppo di scelte");
    assert.equal(await page.locator("button[data-case]").count(), 4);
    // L'anno sta nell'etichetta della risposta della prima scheda: «Stipendio medio, 2025: …».
    assert.match((await partsOf(page, "[data-coins-answer] > div")).label, new RegExp(`, ${journeyYear}:`), "l'ultimo anno pubblicato");
    assert.ok((await card(page, 0).innerText()).includes("100"), "100 € di costo del lavoro");
  }
});

check(
  run,
  "VIA-04",
  "le cinque schede condivise: domanda, risposta, figura, cifre di contorno, piede «Metodo e limiti · Fonte ↗ · Condividi»; ogni calcolo del portale è etichettato",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    assert.deepEqual(
      await page.locator(JOURNEY_CARDS).evaluateAll(cards => cards.map(item => item.id)),
      [...JOURNEY_CARD_IDS],
      "le cinque schede, nell'ordine"
    );
    const figures = [
      "[data-coins] .journey-coin",
      "[data-carts] .journey-cart",
      "[data-litre] .journey-litre-bar",
      "[data-history-chart]",
      "[data-savings-values] > *"
    ];
    for (let index = 0; index < 5; index += 1) {
      const one = card(page, index);
      const name = `scheda ${index + 1} (${JOURNEY_CARD_IDS[index] ?? ""})`;
      assert.ok((await one.locator(".playground-head h2").innerText()).length > 0, `${name}: la domanda`);
      const answer = await answerParts(one.locator(".playground-answer > div").first());
      assert.ok(answer.label.trim() !== "" && answer.value.trim() !== "", `${name}: la risposta (${answer.label} · ${answer.value})`);
      assert.ok((await one.locator(figures[index] ?? "").count()) >= 1, `${name}: la figura`);
      // La scoperta sta nelle cifre di contorno o, dove c'è, nel riquadro sotto la figura.
      const readout = plain((await one.locator(".playground-readout").textContent()) ?? "");
      const aha = plain((await one.locator(".journey-aha").allTextContents()).join(" "));
      assert.ok(readout !== "" || aha !== "", `${name}: cifre di contorno o scoperta`);
      const foot = one.locator(".playground-foot");
      assert.equal(plain(await foot.locator("details.card-method > summary").innerText()), "Metodo e limiti", `${name}: «Metodo e limiti»`);
      assert.match(plain(await foot.innerText()), /Fonte: .+↗/, `${name}: la fonte con il suo link`);
      assert.equal(plain(await foot.locator("[data-share]").innerText()), "Condividi", `${name}: «Condividi»`);
    }
    await openAllDetails(page);
    for (let index = 0; index < 5; index += 1) {
      assert.match(plain(await card(page, index).innerText()), /portale/, `scheda ${index + 1}: nessuna etichetta «portale»`);
    }
  }
);

toConfirm(
  run,
  "VIA-05",
  "una scelta di «Chi lavora» porta le cifre a quel caso; quali schede cambiano e se cambia la frase in cima",
  async ({ open, observe }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    assert.deepEqual(await pressedCases(page), ["average"], "all'apertura è scelto lo stipendio medio");
    const lead = await textOf(page, "[data-euro-lead]");
    const before = {
      coins: JSON.stringify(await coinCounts(page)),
      carts: await textOf(page, "[data-carts-answer]"),
      fuel: await textOf(page, "[data-fuel-answer]"),
      history: await textOf(page, "[data-history-answer]"),
      savings: await textOf(page, "[data-savings-answer]")
    };
    for (const id of ["low", "high", "family"] as const) {
      await chooseCase(page, id);
      assert.deepEqual(await pressedCases(page), [id], `scelta «${id}»`);
      assert.notEqual(JSON.stringify(await coinCounts(page)), before.coins, `«${id}»: le monete cambiano`);
    }
    await chooseCase(page, "high");
    observe("frase in cima uguale", (await textOf(page, "[data-euro-lead]")) === lead);
    observe("schede che cambiano con «alto»", {
      monete: JSON.stringify(await coinCounts(page)) !== before.coins,
      carrelli: (await textOf(page, "[data-carts-answer]")) !== before.carts,
      benzina: (await textOf(page, "[data-fuel-answer]")) !== before.fuel,
      storia: (await textOf(page, "[data-history-answer]")) !== before.history,
      risparmio: (await textOf(page, "[data-savings-answer]")) !== before.savings
    });
    assert.equal(await textOf(page, "[data-fuel-answer]"), before.fuel, "la benzina non dipende dallo stipendio");
  }
);

for (const theme of THEMES_BOTH) {
  check(
    run,
    "VIA-06",
    `prima scheda (${theme}): 100 monete, quante nel carrello, la scoperta, la nota del portale, le monete tue nel colore della risposta`,
    async ({ open }) => {
      const page = await open(JOURNEY, { theme });
      assert.equal(await page.locator("[data-coins] .journey-coin:not(.is-extra)").count(), 100);
      const counts = await coinCounts(page);
      const goods = must(counts["goods"], "monete nel carrello");
      // La risposta della scheda condivisa: che cosa misura, la cifra, la nota (D26).
      const answer = await partsOf(page, "[data-coins-answer] > div");
      assert.equal(answer.label, `Stipendio medio, ${journeyYear}: monete che arrivano nel carrello`);
      assert.equal(answer.value, `${goods} su 100`);
      assert.equal(answer.note, `Le altre ${100 - goods} vanno in contributi, imposte sul reddito, IVA e accise.`);
      // La scoperta sta nelle due cifre di contorno, sotto la figura.
      const readout = page.locator("[data-coins-readout] > div");
      assert.equal(await readout.count(), 2);
      const before = await answerParts(readout.nth(0));
      assert.equal(plain(before.label), "Prima della busta paga");
      assert.match(plain(before.note), /contributi e imposte sul reddito/);
      assert.equal(
        italianNumber(must(/^(\d+) monete$/.exec(plain(before.value)), `monete prima della busta paga: ${before.value}`)[1] ?? ""),
        100 - goods - must(counts["consumption"], "monete di IVA e accise"),
        "quante escono prima della busta paga"
      );
      const perEuro = await answerParts(readout.nth(1));
      assert.equal(plain(perEuro.label), "Per mettere 1 euro nel carrello");
      assert.equal(plain(perEuro.note), "è quanto deve costare il lavoro");
      // Le monete sono arrotondate all'intero: il costo si calcola sulla quota esatta, che sta fra goods ± 0,5.
      const cost = italianNumber(must(/^([\d,]+) €$/.exec(plain(perEuro.value)), `costo: ${perEuro.value}`)[1] ?? "");
      assert.ok(cost >= 100 / (goods + 0.5) - 0.01 && cost <= 100 / (goods - 0.5) + 0.01, `costo ${cost} contro ${100 / goods}`);
      // Il confine della risposta, sempre in vista nel piede: calcolo del portale, IVA e accise stimate.
      assert.match(await textOf(page, "#journey-coins .card-boundary"), /^Calcolo del portale su dati Eurostat; IVA e accise sono una stima\./);
      const coin = page.locator('[data-coins] .journey-coin[data-step="goods"]').first();
      assert.equal(await backgroundOf(coin), await themeColor(page, "--primary"), "le monete che restano a te hanno il colore della risposta");
      assert.ok((await coin.evaluate(element => getComputedStyle(element).backgroundColor)) !== "rgba(0, 0, 0, 0)");
    }
  );
}

toConfirm(
  run,
  "VIA-07",
  "«Guarda il viaggio»: le monete si muovono passo per passo con una didascalia; anche con prefers-reduced-motion",
  async ({ open, observe }) => {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      const page = await open(JOURNEY, { reducedMotion });
      const idle = await textOf(page, "[data-caption]");
      await page.locator("[data-play]").click();
      const captions = new Set<string>();
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && captions.size < 4) {
        captions.add(await textOf(page, "[data-caption]"));
        await page.waitForTimeout(300);
      }
      observe(`didascalie viste (${reducedMotion})`, [...captions]);
      observe(`monete in movimento (${reducedMotion})`, await page.locator("[data-coins]").evaluate(element => element.classList.contains("is-playing")));
      if (reducedMotion === "no-preference") {
        assert.ok(captions.size >= 3, `didascalie diverse: ${[...captions].join(" | ")}`);
        assert.ok(!captions.has("") && [...captions].some(caption => caption !== idle));
      }
    }
  }
);

check(run, "VIA-08", "«Lo scontrino in euro» e «Il giorno di liberazione» si aprono e seguono il caso scelto", async ({ open }) => {
  const page = await open(JOURNEY, { width: 390 });
  const receipt = page.locator("#journey-receipt-more");
  const calendar = page.locator("#journey-calendar-more");
  assert.equal(await toggleSummary(receipt), true);
  assert.equal(await toggleSummary(calendar), true);
  assert.match(await textOf(page, "[data-receipt]"), /^Lo scontrino del tuo euro: stipendio medio, \d{4}/);
  assert.match(await textOf(page, "[data-calendar]"), /^Il giorno di liberazione: \d+ \p{L}+/u);
  const mediumReceipt = await textOf(page, "[data-receipt]");
  const mediumCalendar = await textOf(page, "[data-calendar]");
  await chooseCase(page, "high");
  assert.match(await textOf(page, "[data-receipt]"), /stipendio alto/);
  assert.notEqual(await textOf(page, "[data-receipt]"), mediumReceipt);
  assert.notEqual(await textOf(page, "[data-calendar]"), mediumCalendar, "il giorno di liberazione cambia col caso");
});

check(
  run,
  "VIA-09",
  "carrelli dal più al meno (pane e latte in cima, benzina in fondo); contributi e imposte uguali in ogni carrello; «Apri tutti i valori» e «Metodo e limiti»",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 390 });
    const rows = await page.locator("[data-carts] .journey-cart").evaluateAll(items =>
      items.map(item => ({
        name: item.querySelector(".journey-cart-name b")?.textContent ?? "",
        value: item.querySelector(".journey-cart-value")?.textContent ?? "",
        withheld: item.querySelector(".is-withheld")?.getAttribute("style") ?? ""
      }))
    );
    assert.equal(rows.length, 5);
    assert.ok(new Set(rows.map(row => row.withheld)).size === 1, "contributi e imposte pesano uguale in ogni carrello");
    // La scoperta è la cifra di contorno della scheda (D26).
    const withheld = await partsOf(page, "[data-carts-readout] > div");
    assert.match(withheld.label, /^Contributi e imposte/);
    assert.equal(withheld.note, "gli stessi in ogni carrello: cambia solo quanto si prendono IVA e accise");
    const names = rows.map(row => plain(row.name));
    assert.ok(names.includes("Benzina") && names.includes("Pane e latte"));
    const values = rows.map(row => italianNumber(row.value));
    // La risposta dice la forbice dei carrelli: dal meno al più.
    const answer = await partsOf(page, "[data-carts-answer] > div");
    assert.deepEqual(numbersIn(answer.value), [Math.min(...values), Math.max(...values)], `risposta: ${answer.value}`);
    const details = page.locator("[data-carts-table]").locator("xpath=ancestor::details");
    assert.equal(plain(await details.locator("summary").innerText()), "Apri tutti i valori");
    assert.equal(await toggleSummary(details), true);
    assert.equal(await page.locator("[data-carts-table] table").count(), 1, "la tabella");
    assert.equal(await isShown(page.locator("[data-carts-table] table")), true);
    // Il metodo sta in «Metodo e limiti», nel piede della scheda.
    assert.equal(await toggleSummary(page.locator("#journey-carts details.card-method")), true);
    assert.ok(await isShown(page.locator("[data-carts-method]")), "il metodo");
    assert.equal(values[0], Math.max(...values), "in cima il carrello in cui arriva di più (pane e latte)");
    assert.equal(values.at(-1), Math.min(...values), "in fondo quello in cui arriva meno (benzina)");
    assert.deepEqual(
      [...values].sort((a, b) => b - a),
      values,
      "in ordine decrescente"
    );
  }
);

check(run, "VIA-10", "benzina: tasse sul litro in euro e percentuale, la parte di IVA sull'accisa, accisa e IVA divise dal portale", async ({ open }) => {
  const page = await open(JOURNEY);
  // La risposta della scheda condivisa: «Benzina, 2025: tasse in un litro» · «0,98 €» · «su 1,80 € al litro: il 54,3% del prezzo».
  const answer = await partsOf(page, "[data-fuel-answer] > div");
  assert.match(answer.label, /^Benzina, \d{4}: tasse in un litro$/, `etichetta: ${answer.label}`);
  const taxes = italianNumber(must(/^([\d,]+) €$/.exec(answer.value), `tasse: ${answer.value}`)[1] ?? "");
  const found = must(/^su ([\d,]+) € al litro: il ([\d,]+)% del prezzo$/.exec(answer.note), `nota: ${answer.note}`);
  const price = italianNumber(must(found[1], "prezzo"));
  assert.ok(Math.abs((taxes / price) * 100 - italianNumber(must(found[2], "quota"))) <= 0.8, `${taxes} su ${price} non fa ${found[2]}%`);
  assert.match(await textOf(page, "[data-fuel-aha]"), /^E una parte dell’IVA si paga sull’accisa: [\d,]+ € al litro di tassa sulla tassa\.$/);
  const parts = (await page.locator("[data-litre] .journey-litre-parts li b").allInnerTexts()).map(italianNumber);
  assert.equal(parts.length, 4);
  assert.ok(Math.abs(parts.reduce((sum, part) => sum + part, 0) - price) <= 0.03, `le parti ${parts.join("+")} sommano al prezzo ${price}`);
  assert.ok(Math.abs(parts.slice(1).reduce((sum, part) => sum + part, 0) - taxes) <= 0.03, "accisa e le due IVA sono le tasse");
  // Il confine della risposta, nel piede della scheda.
  assert.match(await textOf(page, "#journey-fuel .card-boundary"), /Accisa e IVA le divide il portale, con l’aliquota IVA di legge/);
});

check(
  run,
  "VIA-11",
  "«Dal 2005 a oggi, anno per anno»: toccare un anno sul grafico cambia il litro; sotto, l'ultima settimana del Bollettino e la tabella",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    const details = page.locator("#journey-fuel-more");
    assert.equal(await toggleSummary(details), true);
    const chart = page.locator("[data-fuel-chart]");
    await chart.waitFor();
    await page.waitForFunction(() => document.querySelector("[data-fuel-chart]")?.getAttribute("role") === "slider");
    const latestYear = await fuelYearShown(page);
    const litre = await textOf(page, "[data-litre]");
    const box = await boxOf(chart);
    await page.mouse.click(box.left + box.width * 0.2, box.top + box.height / 2);
    await settle(page);
    const early = await fuelYearShown(page);
    assert.ok(early < latestYear, `toccando a sinistra l'anno passa da ${latestYear} a ${early}`);
    assert.notEqual(await textOf(page, "[data-litre]"), litre, "il litro disegnato sopra cambia");
    await page.mouse.click(box.left + box.width * 0.6, box.top + box.height / 2);
    await settle(page);
    const middle = await fuelYearShown(page);
    assert.ok(middle > early, `più a destra anno più alto: ${early} poi ${middle}`);
    // L'ultima settimana del Bollettino è la cifra di contorno della scheda (D26).
    const latest = await partsOf(page, "[data-fuel-readout] > div");
    assert.match(latest.label, /^Ultima settimana pubblicata, \d{1,2}°? \p{L}+ \d{4}$/u, `etichetta: ${latest.label}`);
    assert.match(latest.value, /^[\d,]+ € al litro$/);
    assert.match(latest.note, /^di cui [\d,]+ € di tasse$/);
    assert.equal(await page.locator("[data-fuel-table] table").count(), 1, "la tabella");
  }
);

check(
  run,
  "VIA-12",
  "storia: quanto arrivava nel carrello nel primo e nell'ultimo anno, la distanza basso-alto, il calcolo del portale, l'interruzione del modello",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    const firstBreak = Math.min(...euroJourney.coverage.breakYears);
    const lastComparable = firstBreak - 1;
    // Il confine della risposta: calcolo del portale, e da quando Eurostat calcola in un altro modo.
    const boundary = await textOf(page, "[data-history-note]");
    assert.match(boundary, /^Calcolo del portale su dati Eurostat\./, `confine: ${boundary}`);
    assert.match(boundary, new RegExp(`Dal ${firstBreak} Eurostat calcola in un altro modo: i confronti si fermano al ${lastComparable}\\.`));
    const answer = await partsOf(page, "[data-history-answer] > div");
    assert.match(
      answer.label,
      new RegExp(`, ${lastComparable}: euro nel carrello su 100 € di costo del lavoro$`),
      `l'ultimo anno confrontabile è il ${lastComparable}: ${answer.label}`
    );
    assert.match(answer.value, /^[\d,]+ €$/);
    assert.match(answer.note, new RegExp(`^Nel ${euroJourney.coverage.startYear} erano [\\d,]+ €\\.$`), `nota: ${answer.note}`);
    const gap = await partsOf(page, "[data-history-readout] > div");
    assert.equal(gap.label, `Fra stipendio basso e stipendio alto, ${lastComparable}`);
    assert.match(gap.value, /^[\d,]+ €$/);
    assert.match(gap.note, new RegExp(`^di distanza su 100 €; nel ${euroJourney.coverage.startYear} erano [\\d,]+ €$`));
    const details = page.locator("[data-history-table]").locator("xpath=ancestor::details");
    assert.equal(await toggleSummary(details), true);
    assert.equal(await page.locator("[data-history-table] table").count(), 1);
    assert.ok((await boxOf(page.locator("[data-history-chart]"))).height > 100, "il grafico ha altezza");
    // Il metodo sta in «Metodo e limiti», nel piede della scheda.
    const methodDetails = page.locator("#journey-history details.card-method");
    assert.equal(await toggleSummary(methodDetails), true);
    const method = plain(await methodDetails.innerText());
    assert.match(method, /OCSE/);
    assert.match(method, /EUROMOD/);
    assert.match(method, new RegExp(String(firstBreak)));
    assert.match(method, /linea tratteggiata/);
  }
);

check(
  run,
  "VIA-13",
  "risparmio: i 1.000 € in BTP tolte le tasse, il materasso, quanto servono per le stesse cose; «Apri il conto» apre grafico, anni e tabella; le aliquote in «Metodo e limiti»",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    assert.match(await textOf(page, "#journey-savings-title"), new RegExp(`^Che fine hanno fatto 1\\.000 euro del ${euroJourney.coverage.startYear}\\?$`));
    // La risposta è il BTP tolte le tasse; le altre tre cifre stanno sotto, come cifre di contorno.
    const answer = await partsOf(page, "[data-savings-answer] > div");
    assert.match(answer.label, /^In BTP decennali, \d{4}, tolte le tasse$/, `etichetta: ${answer.label}`);
    assert.match(answer.value, /^[\d.]+ €$/);
    assert.match(answer.note, new RegExp(`1\\.000 euro messi da parte nel ${euroJourney.coverage.startYear}$`));
    const items = page.locator("[data-savings-values] > div");
    assert.equal(await items.count(), 3);
    const valueAt = async (index: number): Promise<AnswerParts> => {
      const item = await answerParts(items.nth(index));
      return { label: plain(item.label), value: plain(item.value), note: plain(item.note) };
    };
    const mattress = await valueAt(0);
    assert.equal(mattress.label, "Sotto il materasso");
    assert.equal(mattress.value, "1.000 €");
    const needed = await valueAt(1);
    assert.equal(needed.label, "Per comprare le stesse cose");
    assert.match(needed.value, /^[\d.]+ €$/);
    assert.match(needed.note, /^euro del \d{4}$/);
    const taxes = await valueAt(2);
    assert.equal(taxes.label, "Tasse sugli interessi");
    assert.match(taxes.value, /^[\d.]+ €$/);
    assert.match(taxes.note, /^pagate in \d+ anni$/);
    assert.match(await textOf(page, "[data-savings-aha]"), /Sugli interessi si paga ancora/);
    assert.match(await textOf(page, "[data-savings-note]"), /^Scenario del portale/);
    const details = page.locator("#journey-savings-more");
    assert.equal(await toggleSummary(details), true);
    assert.match(await textOf(page, "[data-savings-lost]"), /In \d+ anni su \d+ il BTP, tolte le tasse, ha reso meno dell’inflazione/);
    assert.ok((await boxOf(page.locator("[data-savings-chart]"))).height > 100, "il grafico");
    assert.equal(await page.locator("[data-savings-table] table").count(), 1, "la tabella");
    // Le aliquote sugli interessi, con la data da cui valgono, in «Metodo e limiti».
    const method = page.locator("#journey-savings details.card-method");
    assert.equal(await toggleSummary(method), true);
    assert.match(plain(await method.innerText()), /Le tasse sugli interessi dei titoli di Stato \(BTP e BOT\): [\d,]+% \(/);
  }
);

check(
  run,
  "VIA-14",
  "«Le aliquote di legge e i dati della pagina» e «Metodo e limiti»: fonte e calcolo del portale, ogni aliquota con la sua norma e il link a Normattiva (in vigore al 31 dicembre 2025) o EUR-Lex",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    await openAllDetails(page);
    const laws = page.locator("#journey-laws-more");
    assert.equal(plain(await laws.locator("summary").first().innerText()), "Le aliquote di legge e i dati della pagina");
    // Che cosa è della fonte e che cosa è calcolo del portale: nel metodo della prima scheda.
    const method = plain(await page.locator("#journey-coins details.card-method").innerText());
    assert.match(method, /una stima del portale/);
    assert.match(method, /sono di Eurostat/);
    // Le norme: l'elenco in fondo alla pagina e quelle citate nel metodo della benzina. I link
    // interni (#journey-fuel-title) e i dati della pagina (/data/) non sono norme.
    const links = await page
      .locator("#journey-laws-more a, #journey-fuel details.card-method a")
      .evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
    const legal = links.filter(href => href.startsWith("https://") && !href.includes("eurostat") && !href.includes("energy.ec.europa.eu"));
    assert.ok(legal.length >= 10, `${legal.length} collegamenti alle norme`);
    for (const href of legal) {
      const url = new URL(href);
      assert.ok(url.hostname === "www.normattiva.it" || url.hostname === "eur-lex.europa.eu", `${href} non è su Normattiva o EUR-Lex`);
      if (url.hostname === "www.normattiva.it") assert.ok(href.includes("vig=2025-12-31"), `${href}: manca la versione in vigore al 31 dicembre 2025`);
    }
    const rates = (await laws.locator("li").allInnerTexts()).map(plain);
    assert.ok(rates.length >= 10, `${rates.length} aliquote nell'elenco`);
    assert.ok(
      rates.every(item => / · (Normattiva|EUR-Lex) ↗$/.test(item)),
      `ogni aliquota porta la sua norma: ${rates.filter(item => !/ · (Normattiva|EUR-Lex) ↗$/.test(item)).join(" | ")}`
    );
    assert.ok(
      rates.some(item => item.includes("art.")),
      "le aliquote citano la norma (articolo)"
    );
  }
);

for (const theme of THEMES_BOTH) {
  check(run, "VIA-15", `a 390 px (${theme}) con tutti gli «apri» aperti: nessuno scorrimento orizzontale, nessuna didascalia tagliata`, async ({ open }) => {
    const page = await open(JOURNEY, { width: 390, theme });
    const overflow = await horizontalOverflow(page, { openAllDetails: true });
    assert.equal(overflow.overflows, false, `${overflow.scrollWidth} > ${overflow.clientWidth}: ${overflow.offenders.join("; ")}`);
    const clipped = await page.locator("#viaggio *").evaluateAll(nodes =>
      nodes
        .filter(node => {
          if (!node.checkVisibility() || node.closest(".visually-hidden") !== null || node.children.length > 0 || node.textContent.trim() === "") return false;
          const style = getComputedStyle(node);
          const clips = style.overflowX === "hidden" || style.overflowX === "clip" || style.textOverflow === "ellipsis";
          return clips && node.scrollWidth > node.clientWidth + 1;
        })
        .map(node => `${node.tagName.toLowerCase()}.${node.getAttribute("class") ?? ""}: «${node.textContent.trim().slice(0, 50)}»`)
    );
    assert.deepEqual(clipped, [], "testi tagliati");
    // Le didascalie della scheda condivisa: il confine nel piede e le note delle cifre di contorno.
    for (const selector of [".journey-caption", ".card-boundary", ".playground-readout small", ".scroll-table-caption", ".journey-aha"]) {
      const boxes = await page
        .locator(selector)
        .evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => node.getBoundingClientRect().right));
      assert.ok(
        boxes.every(right => right <= 390.5),
        `${selector} esce a destra: ${boxes.join(", ")}`
      );
    }
  });
}

toConfirm(
  run,
  "VIA-16",
  "premere EN dopo una scelta di «Chi lavora»: la scelta sta nell'indirizzo (?profilo=, D30) e la pagina inglese riparte da lì",
  async ({ open, observe }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    await chooseCase(page, "high");
    assert.equal(new URL(page.url()).search, "?profilo=high", "la scelta del lettore è nell'indirizzo");
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    await page.waitForURL(url => url.pathname === `/en${JOURNEY}`);
    await page.waitForSelector("button[data-case]");
    await settle(page);
    const url = new URL(page.url());
    observe("indirizzo", `${url.pathname}${url.search}${url.hash}`);
    observe("scelta nella pagina inglese", await pressedCases(page));
    assert.equal(url.search, "?profilo=high", "la scelta passa alla pagina inglese con l'indirizzo");
    assert.deepEqual(await pressedCases(page), ["high"]);
    // Tornare al valore di partenza toglie il parametro: l'indirizzo della pagina intatta resta pulito.
    await chooseCase(page, "average");
    assert.equal(new URL(page.url()).search, "", "lo stipendio medio non scrive nulla nell'indirizzo");
  }
);

check(run, "VIA-17", "nessun modulo da compilare né campo in cui scrivere (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(JOURNEY, { lang });
    await openAllDetails(page);
    assert.equal(await page.locator("main :is(input, textarea, select, form, [contenteditable]:not([contenteditable='false']))").count(), 0, lang);
  }
});

check(run, "VIA-18", "il gasolio non compare in nessuna scheda (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(JOURNEY, { lang });
    const text = await allText(page);
    assert.ok(!/gasolio|diesel/i.test(text), `${lang}: gasolio nel testo`);
    for (const id of CASE_IDS) {
      await chooseCase(page, id);
      assert.ok(!/gasolio|diesel/i.test(normalizeText(await page.locator("main").innerText())), `${lang} ${id}`);
    }
  }
});

check(run, "VIA-19", "«a tempo pieno» non compare nella definizione dello stipendio medio", async ({ open }) => {
  const page = await open(JOURNEY);
  assert.ok(!/a tempo pieno/i.test(await allText(page)));
  const english = await open(JOURNEY, { lang: "en" });
  assert.ok(!/full[- ]time/i.test(await allText(english)), "nemmeno «full-time» in inglese");
});

check(run, "VIA-20", "cifre da quattro numeri col punto delle migliaia; cifra e unità mai separate su due righe", async ({ open }) => {
  const page = await open(JOURNEY, { width: 390 });
  const text = await allText(page);
  const unseparated = [...text.matchAll(/(?<![\d.,])\d{4}(?![\d.,])\s?€/g)].map(match => match[0]);
  assert.deepEqual(unseparated, [], "importi da quattro cifre senza punto");
  for (const id of CASE_IDS) {
    await chooseCase(page, id);
    const caseText = normalizeText(await page.locator("main").innerText());
    assert.deepEqual(
      [...caseText.matchAll(/(?<![\d.,])\d{4}(?![\d.,])\s?€/g)].map(match => match[0]),
      [],
      `caso ${id}`
    );
  }
  const broken = await page.locator("#viaggio").evaluate(root => {
    const found: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!(node instanceof Text) || parent?.checkVisibility() !== true) continue;
      for (const match of node.data.matchAll(/(\d)\s+(€|mld|mln|mila)/g)) {
        const digitAt = match.index;
        const unitAt = digitAt + match[0].length - (match[2] ?? "").length;
        const digit = document.createRange();
        digit.setStart(node, digitAt);
        digit.setEnd(node, digitAt + 1);
        const unit = document.createRange();
        unit.setStart(node, unitAt);
        unit.setEnd(node, unitAt + 1);
        const digitRect = digit.getClientRects()[0];
        const unitRect = unit.getClientRects()[0];
        if (digitRect !== undefined && unitRect !== undefined && Math.abs(unitRect.top - digitRect.top) > 3)
          found.push(`«${match[0]}» in «${node.data.trim().slice(0, 60)}»`);
      }
    }
    return found;
  });
  assert.deepEqual(broken, [], "cifre separate dalla loro unità su due righe");
});

check(run, "VIA-21", "nessuna indicazione ↔ del trascinamento sui grafici della pagina (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(JOURNEY, { lang });
    const text = await allText(page);
    assert.ok(!text.includes("↔"), `${lang}: ↔ nel testo`);
    assert.ok(!/trascina|drag/i.test(text), `${lang}: invito a trascinare`);
    assert.equal(await page.locator(".timeline-compare, .analysis-play-hint:has-text('↔')").count(), 0);
  }
});

// Non verificabili da un browser (nel rapporto):
//  - VOC-16: che i collegamenti alle fonti esterne (RGS, Normattiva, Agenzia delle Entrate, Eurostat,
//    ISTAT, Banca d'Italia, CPT) rispondano: si controlla il dominio e il protocollo, non la rete.
//  - VIA-12: che il grafico segni l'interruzione del modello: si controlla il testo («linea tratteggiata»)
//    e la nota sul metodo, non i pixel del canvas.
// FINE-DEL-FILE
