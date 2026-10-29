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
import { allocateCoins, basketComparison, coinMilestones, companyPerGross, journey, latestLitre } from "../../src/site/euro-journey-model.ts";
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
  // Il testo intero del pulsante della riga: dopo D38 dice solo gli euro, mai la quota.
  readonly text: string;
}

// Le righe dello scontrino con i testi presi da textContent: quelle dentro il dettaglio chiuso
// «Altre N righe» hanno innerText vuoto. Le righe dicono solo gli euro (D38): la quota di ogni
// voce sta nella tabella di «Dettagli, metodo e fonte» (#tax-table), una riga per riga dello
// scontrino, nello stesso ordine.
async function receiptRows(page: Page): Promise<readonly ReceiptRow[]> {
  const rows = await page.evaluate(() => {
    const shares = [...document.querySelectorAll("#tax-table tbody tr")].map(row => row.querySelector("td:last-child")?.textContent ?? "");
    return [...document.querySelectorAll("#tax-receipt [data-mission]")].map((button, index) => ({
      code: button.getAttribute("data-mission") ?? "",
      label: button.querySelector("span")?.textContent.trim() ?? "",
      euros: button.querySelector("b")?.textContent ?? "",
      share: shares[index] ?? "",
      expanded: button.getAttribute("aria-expanded") === "true",
      text: button.textContent
    }));
  });
  return rows.map(row => ({ ...row, euros: italianNumber(row.euros), share: italianNumber(row.share) }));
}

// Apre «Dettagli, metodo e fonte» dello scontrino: la riga del prestito, la tabella e il metodo
// stanno lì dentro dopo D38.
async function openTaxDetails(page: Page): Promise<void> {
  const details = page.locator("#tax-details");
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) await toggleSummary(details);
}

async function receiptTotal(page: Page): Promise<number> {
  return italianNumber(await textOf(page, "#tax-total"));
}

// «Cambia il reddito» (integrazione aaf06e26): i campi del reddito e dell'IRPEF stanno in un dettaglio
// chiuso dentro la scheda dello scontrino, sopra le righe. Si apre una volta; poi resta com'è.
async function openTaxChange(page: Page): Promise<void> {
  const details = page.locator("#tax-change");
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) await toggleSummary(details);
}

async function setIncome(page: Page, value: number | string): Promise<void> {
  await openTaxChange(page);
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
    const total = page.locator("#tax-total");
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

// Dopo aaf06e26 il modulo non è più una sezione a sé: «Cambia il reddito» è un dettaglio chiuso dentro
// la scheda dello scontrino, sopra le righe. Sotto i 1200 px i contributi stanno sotto la scheda.
for (const width of [390, 820, 1199]) {
  check(run, "TAS-04", `a ${width} px il modulo sta chiuso dentro la scheda dello scontrino e i contributi stanno sotto la scheda`, async ({ open }) => {
    const page = await open(TAX, { width });
    const card = page.locator(".tax-receipt-card");
    assert.equal(await card.locator("#tax-change #tax-form").count(), 1, "il modulo sta in «Cambia il reddito», dentro la scheda");
    assert.equal(await page.locator("#tax-change").evaluate(element => element instanceof HTMLDetailsElement && element.open), false, "chiuso all'arrivo");
    assert.ok(!(await isShown(page.locator("#tax-income"))), "i campi non si vedono finché il dettaglio è chiuso");
    const cardBox = await boxOf(card);
    const contributions = await boxOf(page.locator("#tax-contrib"));
    assert.ok(
      contributions.top >= cardBox.bottom - 1,
      `i contributi partono a ${Math.round(contributions.top)} px, la scheda finisce a ${Math.round(cardBox.bottom)} px`
    );
  });
}

for (const width of [1200, 1280, 1440]) {
  check(run, "TAS-04", `a ${width} px la scheda dello scontrino sta a sinistra e i contributi a destra`, async ({ open }) => {
    const page = await open(TAX, { width, height: 900 });
    const card = await boxOf(page.locator(".tax-receipt-card"));
    const contributions = await boxOf(page.locator("#tax-contrib"));
    assert.ok(card.right <= contributions.left + 1, `scheda fino a ${Math.round(card.right)} px, i contributi partono a ${Math.round(contributions.left)} px`);
    assert.ok(Math.abs(card.top - contributions.top) <= 2, `stessa riga: ${Math.round(card.top)} contro ${Math.round(contributions.top)} px`);
  });
}

// Righe in vista: quattro sotto i 768 px (poi «Altre 9 righe»), cinque da 768 px («Altre 8 righe»);
// da 1200 px il dettaglio è aperto e le righe sono tutte e tredici.
check(
  run,
  "TAS-05",
  "quattro righe sul telefono e cinque da 768 px, le altre in «Altre N righe» chiuso sotto i 1200 px, aperto da 1200 px",
  async ({ open }) => {
    for (const [width, openRows] of [
      [390, 4],
      [767, 4],
      [768, 5],
      [820, 5],
      [1199, 5]
    ] as const) {
      const page = await open(TAX, { width });
      const rows = await receiptRows(page);
      assert.equal(rows.length, 13, "tredici righe in tutto");
      // D38: ogni riga dice solo gli euro; la quota sta nella tabella dei dettagli.
      assert.deepEqual(
        rows.filter(row => row.text.includes("%")).map(row => plain(row.text)),
        [],
        "righe dello scontrino con la quota accanto agli euro"
      );
      const more = page.locator("details.tax-receipt-more");
      assert.equal(await more.locator("summary").innerText(), `Altre ${13 - openRows} righe dello scontrino`, `a ${width} px`);
      assert.equal(await more.evaluate(element => element instanceof HTMLDetailsElement && element.open), false, `chiuso a ${width} px`);
      const shown = await page
        .locator("#tax-receipt [data-mission]")
        .evaluateAll(buttons => buttons.filter(button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length);
      assert.equal(shown, openRows, `a ${width} px si vedono ${openRows} righe`);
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
  }
);

check(run, "TAS-06", "la voce più grande della frase è la prima riga, con la stessa quota e gli stessi euro", async ({ open }) => {
  const page = await open(TAX);
  const sentence = await textOf(page, "#tax-answer");
  const found = must(/la voce più grande è “(.+)”: il ([\d,]+)%, cioè (\d[\d.]*) €/.exec(sentence), `frase: ${sentence}`);
  const first = must((await receiptRows(page))[0], "prima riga");
  assert.equal(plain(first.label), plain(must(found[1], "voce")));
  assert.equal(first.share, italianNumber(must(found[2], "quota")));
  assert.equal(first.euros, italianNumber(must(found[3], "euro")));
});

check(
  run,
  "TAS-07",
  "sotto lo scontrino, in «Dettagli», la riga del prestito: fuori dal totale, con i miliardi del bilancio e il calcolo del portale",
  async ({ open }) => {
    const page = await open(TAX);
    const note = page.locator("#tax-borrowed");
    // D38: il paragrafo del prestito sta nell'unico «Dettagli, metodo e fonte» dello scontrino.
    assert.equal(await page.locator("#tax-details #tax-borrowed").count(), 1, "la riga del prestito sta in «Dettagli, metodo e fonte»");
    await openTaxDetails(page);
    assert.ok(await isShown(note), "aperti i dettagli, la riga del prestito si vede");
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
  }
);

check(run, "TAS-08", "scrivere un altro reddito aggiorna frase, totale, righe, prestito e «Lo sapevi?»", async ({ open }) => {
  const page = await open(TAX);
  // Prestito, contributi e due «Lo sapevi?» stanno nei dettagli dopo D38: aperti, si leggono.
  await openAllDetails(page);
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
  await openTaxChange(page);
  const button = page.locator("#tax-average");
  const label = await button.innerText();
  const average = italianNumber(must(/\(([\d.]+) €\)/.exec(plain(label)), `etichetta del pulsante: ${label}`)[1] ?? "");
  await button.click();
  await settle(page);
  // Il campo è testo con i separatori delle migliaia («25.820»): si legge come lo legge una persona.
  assert.equal(italianNumber(await page.locator("#tax-income").inputValue()), average);
  assert.match(await textOf(page, "#tax-answer"), new RegExp(`^Con un reddito di ${integerFormat.format(average).replace(".", "\\.")} € paghi circa`));
  assert.equal(await receiptTotal(page), Math.round(estimateIrpef(average)));
});

toConfirm(run, "TAS-11", "correggere a mano l'IRPEF: frase, scontrino e nota del modulo", async ({ open, observe }) => {
  const page = await open(TAX);
  await openTaxChange(page);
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
    observe(`totale con ${value}`, (await page.locator("#tax-total").count()) === 0 ? null : await receiptTotal(page));
  }
  // Il campo è testo con la tastiera numerica (Apple HIG, Text fields): un campo number leggeva
  // «30.000» come 30. Un campo di testo non ha un massimo da dichiarare.
  assert.equal(await page.locator("#tax-income").getAttribute("type"), "text");
  assert.equal(await page.locator("#tax-income").getAttribute("inputmode"), "numeric");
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
  // D38: il riquadro dice una cifra sola (quello che il datore versa per la tua pensione); la tua
  // quota e il resto stanno nel suo «Dettagli, metodo e fonte».
  const figures = await page
    .locator("#tax-contrib b")
    .evaluateAll(nodes => nodes.filter(node => node.closest("details") === null).map(node => node.textContent));
  assert.equal(figures.length, 1, `cifre in vista nel riquadro dei contributi: ${figures.join(", ")}`);
  assert.match(plain(await textOf(page, "#tax-contrib")), /non vanno allo Stato/, "in vista: i contributi non vanno allo Stato");
  await toggleSummary(page.locator("#tax-contrib details.card-details"));
  const text = await textOf(page, "#tax-contrib");
  assert.match(text, /riguarda solo l’IRPEF/);
  assert.match(text, /vanno all’INPS/);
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
  // D38: due «Lo sapevi?» in vista (gli interessi, la sanità), gli altri due dietro «Di più».
  const inView = await textOf(page, "#tax-facts");
  assert.match(inView, /non comprano niente/, "in vista: gli interessi");
  assert.match(inView, /La sanità non ha una riga sua/, "in vista: la sanità");
  assert.ok(!(await isShown(page.locator("#tax-facts details.tax-facts-more article").first())), "la velocità della spesa sta dietro «Di più», chiuso");
  await toggleSummary(page.locator("#tax-facts details.tax-facts-more"));
  const facts = await textOf(page, "#tax-facts");
  const found = must(/(\d[\d.]*) € non comprano niente/.exec(facts), `interessi in «Lo sapevi?»: ${facts}`);
  assert.equal(italianNumber(must(found[1], "interessi")), interestRow.euros, "gli interessi sono gli euro della riga del debito dello scontrino");
  assert.match(facts, /Il bilancio autorizza circa [\d.]+ € di spese al secondo/);
  assert.match(facts, /la tua IRPEF \(7\.100 €\) ne copre/);
  assert.ok(!/lo Stato spende/i.test(facts));
});

check(run, "TAS-20", "«Cambia il reddito ↓» apre il modulo, «Fonte e metodo ↓» porta al metodo", async ({ open }) => {
  const page = await open(TAX, { width: 390 });
  const section = page.locator(".section-heading");
  await section.getByRole("link", { name: "Cambia il reddito ↓" }).click();
  await page.waitForURL(url => url.hash === "#tax-change");
  await settleScroll(page);
  assert.equal(await page.locator("#tax-change").evaluate(element => element instanceof HTMLDetailsElement && element.open), true, "il dettaglio si apre");
  assert.ok(await isShown(page.locator("#tax-income")), "il campo del reddito si vede");
  const form = await boxOf(page.locator("#tax-form"));
  assert.ok(form.top >= -1 && form.top < 600, `il modulo è in vista (bordo superiore a ${Math.round(form.top)} px)`);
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
  // Il metodo sta in «Dettagli, metodo e fonte» dello scontrino (D38): si apre prima.
  await openTaxDetails(page);
  await page.locator('#tax-boundary a[href="/vocabolario#scaglione"]').click();
  await page.waitForURL(url => url.pathname === "/vocabolario" && url.hash === "#scaglione");
  await page.waitForSelector("#scaglione");
  assert.ok(await isShown(page.locator("#scaglione")), "la parola esiste nel vocabolario");
});

check(run, "TAS-22", "le righe sommano al totale, e il totale è l'IRPEF della frase, non l'IRPEF più il prestito", async ({ open }) => {
  const page = await open(TAX);
  await openTaxDetails(page);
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
    const color = await colorOf(page.locator("#tax-total"));
    assert.equal(color, await themeColor(page, "--primary"));
    assert.notEqual(color, await themeColor(page, "--ink"));
  });
}

check(run, "TAS-24", "«il bilancio autorizza» e mai «lo Stato spende» (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(TAX, { lang });
    await setIncome(page, 42_000);
    // Prestito e velocità della spesa stanno nei dettagli dopo D38: si leggono aperti.
    await openAllDetails(page);
    const text = normalizeText(await page.locator("main").innerText());
    assert.ok(!/lo Stato spende|the State spends/i.test(text), `${lang}: «lo Stato spende» compare nel testo`);
    assert.match(text, lang === "it" ? /Il bilancio autorizza/ : /budget authori[sz]es/i);
  }
});

// TAS-25 ritirato (integrazione aaf06e26): il modulo non è più una sezione a sé, sta chiuso dentro la
// scheda dello scontrino dietro «Cambia il reddito»; la sua posizione la controlla TAS-04.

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

// La cifra grande del confronto, in decimi dopo D38: «Fra 7 e 8 su 10».
async function resultHeadline(page: Page): Promise<string> {
  return textOf(page, "#income-result h3 strong");
}

// L'intervallo esatto, in percento («69,7–81,3%»): dopo D38 sta nel «Dettagli, metodo e fonte» del
// risultato, primo paragrafo. Letto da textContent: i dettagli possono essere chiusi.
async function resultRange(page: Page): Promise<string> {
  return plain(
    await page
      .locator("#income-result .card-details-body p strong")
      .first()
      .evaluate(node => node.textContent)
  );
}

// Tutto il testo del risultato, anche quello dei dettagli chiusi.
async function resultText(page: Page): Promise<string> {
  return plain(await page.locator("#income-result").evaluate(node => node.textContent));
}

// La cifra grande che il confronto deve scrivere (D38): gli estremi dell'intervallo in decimi,
// arrotondati al decimo più vicino, senza decimali e senza il complemento.
function expectedTenths([low, high]: CountBounds, total: number): string {
  const lowTenth = Math.round(((low / total) * 100) / 10);
  const highTenth = Math.round(((high / total) * 100) / 10);
  if (lowTenth !== highTenth) return `Fra ${lowTenth} e ${highTenth} su 10`;
  if (lowTenth === 0) return "Quasi nessuno";
  if (lowTenth === 10) return "Quasi tutti";
  return `Circa ${lowTenth} su 10`;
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

// «Mostra tutte le 34 classi MEF» sta nel «Dettagli, metodo e fonte» sotto la tabella dopo D38.
async function openOverviewDetails(page: Page): Promise<void> {
  const details = page.locator("details.income-overview-details");
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) await toggleSummary(details);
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

// Dopo l'integrazione aaf06e26 la scheda della tabella viene prima del confronto: nella prima
// schermata, dopo h1 e frase, c'è il menu «Fascia d'età» sopra la tabella; il modulo «Dove ti
// collochi?» segue la tabella.
check(
  run,
  "RED-04",
  "prima schermata a 390×844: h1 e frase, poi «Fascia d'età» sopra la tabella; il modulo del confronto sta dopo la tabella",
  async ({ open }) => {
    const page = await open(INCOME, { width: 390, height: 844 });
    const screen = await firstScreen(page);
    assert.ok(screen.h1InFirstScreen && screen.answerInFirstScreen, "h1 e frase nella prima schermata");
    const picker = await boxOf(page.locator("#income-distribution-age"));
    const pickerBox = await boxOf(page.locator(".income-cohort-picker"));
    const table = await boxOf(page.locator("#income-distribution table"));
    assert.ok(pickerBox.top >= screen.answerBottom, "il menu sta dopo la frase");
    assert.ok(pickerBox.bottom <= 844, `il menu finisce a ${Math.round(pickerBox.bottom)} px`);
    assert.ok(picker.bottom <= table.top + 1, "il menu sta sopra la tabella");
    const amount = await boxOf(page.locator("#income-amount"));
    const submit = await boxOf(page.locator("#income-submit"));
    assert.ok(amount.top >= table.bottom, `il campo del reddito (${Math.round(amount.top)} px) sta dopo la tabella (fino a ${Math.round(table.bottom)} px)`);
    assert.ok(submit.top > amount.bottom, "«Confronta →» segue il campo");
  }
);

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
  // D38: l'invito a toccare una fascia chiude l'unica didascalia sotto la tabella.
  check(run, "RED-06", `a ${width} px «Scegli una fascia di reddito» sta nella didascalia sotto la tabella`, async ({ open }) => {
    const page = await open(INCOME, { width });
    const hint = page.locator(".income-reading");
    // Dopo l'invito la didascalia dichiara la fascia «> 100» del portale (integrazione 055691b3).
    assert.match(await textOf(page, ".income-reading"), /Scegli una fascia di reddito\./);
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

check(run, "RED-09", "«Mostra tutte le 34 classi MEF» passa dalle 8 fasce alle 34 classi ufficiali e torna indietro", async ({ open }) => {
  const page = await open(INCOME, { width: 1280 });
  await openOverviewDetails(page);
  const toggle = page.locator("#income-detail");
  assert.equal(await page.locator(".income-data-row").count(), 8);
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
  assert.equal(await page.locator(".income-data-row").count(), 8, "tornano le 8 fasce");
});

// Dopo D38 la cifra grande è in decimi («Fra 7 e 8 su 10 dei contribuenti italiani dichiarano meno
// di te»); l'intervallo esatto in percento, i contribuenti del confronto e il confronto con tutta
// Italia stanno nel «Dettagli, metodo e fonte» del risultato. La classe MEF e il calcolo del
// portale restano in vista sotto la barra.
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
      assert.ok(expected.below[0] !== expected.below[1], "per questi importi l'intervallo non è un punto");
      const headline = await resultHeadline(page);
      assert.equal(headline, expectedTenths(expected.below, expected.total), "la cifra grande è in decimi, senza decimali");
      assert.match(await textOf(page, "#income-result h3"), /(dei|i) contribuenti italiani dichiara(no)? meno di te$/, "senza il complemento");
      const shown = percentsIn(await resultRange(page));
      assert.equal(shown.length, 2, `nei dettagli un intervallo, non un punto: ${await resultRange(page)}`);
      assert.ok(
        Math.abs(must(shown[0], "minimo") - low) <= 0.11 && Math.abs(must(shown[1], "massimo") - high) <= 0.11,
        `${shown.join("–")} contro ${low}–${high}`
      );
      const visible = await textOf(page, "#income-result");
      assert.ok(visible.includes(`«${expected.bandLabel}»`), `il nome ufficiale della classe MEF «${expected.bandLabel}», in vista`);
      assert.match(visible, /calcolo del portale/);
      assert.ok(
        (await resultText(page)).includes(`il confronto ne comprende ${integerFormat.format(expected.total)}`),
        "quanti contribuenti entrano nel confronto"
      );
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
  const comparison = comparisonFor(30_000, "25 - 44");
  const text = await resultText(page);
  observe("risultato", text);
  assert.equal(await resultHeadline(page), expectedTenths(comparison.below, group.total));
  assert.match(await textOf(page, "#income-result h3"), /(dei|i) contribuenti di 25–44 anni dichiara(no)? meno di te$/);
  assert.match(text, /dei contribuenti di 25–44 anni dichiara meno di te/);
  assert.ok(text.includes(`il confronto ne comprende ${integerFormat.format(group.total)}`));
  assert.match(text, /E rispetto a tutta Italia\?/, "nei dettagli, il confronto con tutta Italia");
  const [low, high] = expectedPercents(comparison.below, group.total);
  const shown = percentsIn(await resultRange(page));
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
    observe(`cifra grande per ${amount} €`, await resultHeadline(page));
    const range = await resultRange(page);
    observe(`intervallo per ${amount} €`, range);
    assert.equal(percentsIn(range).length >= 1, true);
    const expected = comparisonFor(amount, "all");
    assert.ok((await textOf(page, "#income-result")).includes(`«${expected.bandLabel}»`));
  }
});

toConfirm(run, "RED-14", "reddito molto alto (10.000.000 €): ultima classe ufficiale, intervallo, nessuna stima oltre la fonte", async ({ open, observe }) => {
  const page = await open(INCOME, { width: 1280 });
  await submitIncome(page, "10000000");
  const last = must(income.bands.at(-1), "ultima classe");
  const text = await textOf(page, "#income-result");
  observe("risultato", await resultText(page));
  assert.ok(text.includes(`«${last.label}»`), `cade nell'ultima classe «${last.label}»`);
  const shown = percentsIn(await resultRange(page));
  assert.equal(shown.length, 2, "è un intervallo");
  assert.ok(must(shown[1], "massimo") <= 100);
});

toConfirm(run, "RED-15", "scrivere cifra per cifra: il risultato si aggiorna dopo una breve pausa, non a ogni tasto", async ({ open, observe }) => {
  const page = await open(INCOME, { width: 1280 });
  await submitIncome(page, "10000");
  const first = await resultRange(page);
  await page.locator("#income-amount").fill("");
  await page.locator("#income-amount").pressSequentially("90000", { delay: 30 });
  const immediately = await resultRange(page).catch(() => "");
  observe("subito dopo l'ultimo tasto", immediately);
  assert.equal(immediately, first, "a ogni tasto il risultato non cambia");
  await page.waitForTimeout(800);
  const afterPause = await resultRange(page).catch(() => "");
  observe("dopo la pausa", afterPause);
  assert.notEqual(afterPause, first, "dopo la pausa il risultato è quello nuovo");
  const [low] = expectedPercents(comparisonFor(90_000, "all").below, income.total);
  assert.ok(Math.abs(must(percentsIn(afterPause)[0], "minimo") - low) <= 0.11);
});

// Dopo D38 il metodo è un solo «Dettagli, metodo e fonte» (#fonti-redditi) con cinque titoli dentro,
// non più cinque dettagli annidati: si apre, mostra i suoi paragrafi, si richiude.
check(run, "RED-16", "«Dettagli, metodo e fonte» si apre e si chiude e mostra i titoli del metodo", async ({ open }) => {
  const page = await open(INCOME, { width: 390 });
  const details = page.locator("#fonti-redditi");
  assert.equal(await details.locator("details").count(), 0, "un solo dettaglio, senza dettagli annidati");
  assert.equal(plain(await details.locator("summary").innerText()), "Dettagli, metodo e fonte");
  assert.equal(await toggleSummary(details), true, "si apre");
  const titles = (await details.locator("h3.card-details-title").allInnerTexts()).map(plain);
  assert.ok(titles.length >= 5, `${titles.length} titoli nel metodo`);
  for (const title of ["Un intervallo, non una posizione inventata", "Come trattiamo le celle non pubblicate?"])
    assert.ok(titles.includes(title), `manca il titolo «${title}»: ${titles.join(" | ")}`);
  assert.ok(await isShown(details.locator("p").first()), "mostra il testo");
  assert.equal(await toggleSummary(details), false, "si chiude");
  assert.ok(!(await isShown(details.locator("p").first())), "chiuso, il testo non si vede");
});

check(run, "RED-17", "mai una percentuale sola al posto dell'intervallo, per redditi diversi", async ({ open }) => {
  const page = await open(INCOME, { width: 1280 });
  for (const amount of [0, 8000, 19_999, 30_000, 45_000, 60_000, 150_000, 1_000_000]) {
    await submitIncome(page, String(amount));
    const expected = comparisonFor(amount, "all");
    // La cifra grande è in decimi (D38) e non porta percentuali; l'intervallo esatto sta nei dettagli.
    const headline = await resultHeadline(page);
    assert.ok(!headline.includes("%"), `${amount} €: una percentuale nella cifra grande (${headline})`);
    const shown = percentsIn(await resultRange(page));
    assert.equal(shown.length, expected.below[0] === expected.below[1] ? 1 : 2, `${amount} €: ${shown.join("–")} (modello: ${expected.below.join("–")})`);
    const text = await resultText(page);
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

check(run, "RED-19", "a 390 px la colonna scelta non si stringe quando si apre una fascia (8 fasce e 34 classi)", async ({ open }) => {
  const page = await open(INCOME, { width: 390 });
  await openOverviewDetails(page);
  for (const key of ["all", "25 - 44", "oltre 64"]) {
    await page.locator("#income-distribution-age").selectOption(key);
    for (const detailed of [false, true]) {
      if (detailed !== ((await page.locator("#income-detail").getAttribute("aria-pressed")) === "true")) await page.locator("#income-detail").click();
      await settle(page);
      const before = await cohortWidth(page, key);
      await page.locator(".income-band-button").nth(2).click();
      await settle(page);
      const after = await cohortWidth(page, key);
      assert.ok(Math.abs(after - before) <= 2, `${key} (${detailed ? 34 : 8} righe): da ${before} a ${after} px`);
      assert.ok(after >= 240, `${key}: ${after} px`);
      await page.locator(".income-band-button").nth(2).click();
    }
  }
});

check(run, "RED-20", "a 390 px un solo pulsante-cella per fascia: otto, non ventuno, e nella prima schermata non di più", async ({ open }) => {
  const page = await open(INCOME, { width: 390, height: 844 });
  const cells = page.locator(".income-cell-button");
  const shown = await cells.evaluateAll(
    buttons => buttons.filter(button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length
  );
  assert.equal(shown, 8, "una colonna per otto fasce");
  const inFirstScreen = await cells.evaluateAll(
    buttons =>
      buttons.filter(
        button => button.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && button.getBoundingClientRect().bottom <= window.innerHeight
      ).length
  );
  assert.ok(inFirstScreen < 21, `${inFirstScreen} pulsanti-cella nella prima schermata`);
  assert.ok(inFirstScreen <= 8);
});

check(run, "RED-21", "i nomi ufficiali delle classi MEF restano visibili: nella tabella a 34 classi e nel risultato", async ({ open }) => {
  const page = await open(INCOME, { width: 1280 });
  await openOverviewDetails(page);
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
// Le schede alla prima resa (D38): cinque; poi «Mostra altre» aggiunge 12 schede sotto i 1050 px, 24 da lì.
const CATALOG_FIRST_PAGE = 5;

// «5 di 207» → 207 («5 of 207» nella pagina inglese); «21» → 21: il totale dei risultati, e la
// scritta accanto («famiglie»).
// Il conteggio dice «…» finché le pubblicazioni, che arrivano dopo da catalog.json, non ci sono:
// si aspetta la cifra prima di leggerla.
async function waitForResultCount(page: Page): Promise<void> {
  await page.locator("#result-count").filter({ hasText: /\d/ }).waitFor();
}

async function resultTotal(page: Page): Promise<number> {
  await waitForResultCount(page);
  const text = await textOf(page, "#result-count");
  return italianNumber(must(text.split(/ (?:di|of) /).at(-1), "totale dei risultati"));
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
  // D38: alla prima resa, e dopo ogni filtro, cinque schede (FIRST_PAGE in app/catalog.ts).
  assert.equal(await shownCards(page), Math.min(CATALOG_FIRST_PAGE, total));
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

// La scorciatoia è «/» (Apple HIG, Accessibility: Ctrl+K è la ricerca del browser su Windows e Linux,
// e non si prende). Dentro un campo di testo la barra resta un carattere.
toConfirm(run, "CAT-06", "«/» porta il fuoco nella ricerca, e dentro un campo resta un carattere", async ({ open, observe }) => {
  const page = await open(CATALOG, { width: 1280, height: 900 });
  assert.equal(normalizeText(await page.locator(".search-field kbd").innerText()), "/", "il suggerimento dice il tasto vero");
  for (const combo of ["Control+k", "Meta+k"]) {
    await page.locator("h1").click();
    await page.keyboard.press(combo);
    const focused = await page.evaluate(() => document.activeElement?.id ?? "");
    observe(`fuoco dopo ${combo}`, focused);
  }
  await page.locator("h1").click();
  await page.keyboard.press("/");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "search");
  assert.equal(await page.locator("#search").inputValue(), "", "la barra che porta nella ricerca non si scrive nel campo");
  await page.keyboard.type("a/b");
  assert.equal(await page.locator("#search").inputValue(), "a/b", "nel campo la barra si scrive");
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
    // Con cinque schede alla prima resa (D38), una combinazione da sei famiglie lascia una scheda sola.
    const first = CATALOG_FIRST_PAGE;
    const combo = must(filterCombos(first + 1)[0], `una combinazione con ${first + 1} famiglie`);
    await pickFilter(page, "#content-filter", combo.content);
    if (combo.theme !== "") await pickFilter(page, "#theme-filter", combo.theme);
    assert.equal(await resultTotal(page), first + 1);
    assert.equal(await textOf(page, "#result-count"), `${first} di ${first + 1}`);
    assert.equal(await more.innerText(), "Mostra un’altra famiglia");
    await more.click();
    await settle(page);
    assert.equal(await shownCards(page), first + 1, "arriva l'ultima scheda");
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
check(run, "VOC-01", "l'h1 è «Che cosa vuol dire?» e non è nel menu; /le-mie-tasse ha le sue parole collegate", async ({ open }) => {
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
});

// Il link «Vocabolario» nel piè di pagina, una pagina e una lingua per controllo (ognuno sta nei 10 secondi).
for (const lang of LANGS_BOTH) {
  for (const entry of SITE_PAGES) {
    check(run, "VOC-01", `${entry.path} (${lang}): il link «Vocabolario» sta nel piè di pagina, disegnato e statico`, async ({ open }) => {
      const wanted = lang === "it" ? "/vocabolario" : "/en/vocabolario";
      for (const javaScript of [true, false]) {
        const page = await open(entry.path, { lang, javaScript });
        const links = await page.locator("footer a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
        assert.ok(links.includes(wanted), `${javaScript ? "disegnato" : "statico"}: manca ${wanted}`);
      }
    });
  }
}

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
    // La cifra grande è quella della parola: il versato in Tesoreria ogni 100 € accertati. Le barre
    // dicono una cifra ciascuna (D38), gli euro su 100; i miliardi stanno nella riga sotto.
    const paid = Math.round((totals.paidToTreasury / totals.assessed) * 1000) / 10;
    const collected = Math.round((totals.collected / totals.assessed) * 1000) / 10;
    assert.equal(await exampleFigure(page, "collection"), paid, `${year}: ${text}`);
    const bars = await page
      .locator('[data-example-panel="collection"] .vocabulary-bar')
      .evaluateAll(nodes =>
        nodes.map(node => ({ label: node.querySelector("span")?.textContent ?? "", figures: [...node.querySelectorAll("b")].map(b => b.textContent) }))
      );
    assert.deepEqual(
      bars.map(bar => ({ label: plain(bar.label), figures: bar.figures.map(plain) })),
      [
        { label: "Accertato", figures: ["100 €"] },
        { label: "Riscosso", figures: [`${oneDecimal.format(collected)} €`] },
        { label: "Versato", figures: [`${oneDecimal.format(paid)} €`] }
      ],
      `${year}: una cifra per barra, gli euro su 100`
    );
    assert.ok(
      text.includes(
        `In miliardi: ${oneDecimal.format(totals.assessed / 1e9)} mld € accertati, ${oneDecimal.format(totals.collected / 1e9)} mld € riscossi, ${oneDecimal.format(totals.paidToTreasury / 1e9)} mld € versati.`
      ),
      `${year}: i miliardi accertati, riscossi e versati: ${text}`
    );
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

// /pensioni sul modello A2 (29 ottobre 2026) non rivaluta euro: il collegamento non le serve più.
toConfirm(run, "VOC-17", "da /debito-pubblico e /ricchezza un collegamento al vocabolario per la rivalutazione", async ({ open, observe }) => {
  let missing = 0;
  for (const path of ["/debito-pubblico", "/ricchezza"]) {
    const page = await open(path);
    const hrefs = await page.locator('main a[href*="vocabolario#"]').evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
    observe(`collegamenti al vocabolario su ${path}`, hrefs);
    if (!hrefs.includes("/vocabolario#rivalutato-a-oggi")) missing += 1;
  }
  assert.equal(missing, 0, `${missing} pagine su 2 senza il collegamento a #rivalutato-a-oggi`);
});

for (const lang of LANGS_BOTH) {
  for (const kind of EXAMPLE_KINDS) {
    check(run, "VOC-18", `nessun esempio aperto all'arrivo, nemmeno dall'ancora #${EXAMPLE_ANCHORS[kind]} (${lang})`, async ({ open }) => {
      const page = await open(`${VOCABULARY}#${EXAMPLE_ANCHORS[kind]}`, { lang });
      await settleScroll(page);
      const state = await page.locator("[data-example]").evaluateAll(buttons => buttons.map(button => button.getAttribute("aria-expanded")));
      assert.deepEqual(state, ["false", "false", "false", "false"], `${lang} #${EXAMPLE_ANCHORS[kind]}`);
      const shown = await page.locator("[data-example-panel]").evaluateAll(panels => panels.filter(panel => panel.checkVisibility()).length);
      assert.equal(shown, 0);
    });
  }
}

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
const journeyYear = euroJourney.coverage.latestYear;

// Dopo D38 (#48) la pagina ha tre schede leggere (article.analysis-playground.playground-light),
// già intere nell'HTML: domanda, una cifra, una figura, una didascalia e un solo «Dettagli, metodo e
// fonte». Il profilo è uno solo, lo stipendio medio: i comandi «Chi lavora», l'animazione, la
// scheda del risparmio in BTP sono stati tolti; la serie dal 2002 sta nei dettagli della prima.
const JOURNEY_CARDS = "#viaggio > article.analysis-playground";
const JOURNEY_CARD_IDS = ["journey-coins", "journey-carts", "journey-fuel"] as const;
type JourneyCardId = (typeof JOURNEY_CARD_IDS)[number];

function card(page: Page, index: number): Locator {
  return page.locator(JOURNEY_CARDS).nth(index);
}

// I numeri attesi, dai calcoli puri del sito sullo snapshot (euro-journey-model.ts): le monete dello
// stipendio medio e la scala che ne esce (100, lordo, netto, carrello), le monete degli stipendi
// basso e alto, i carrelli, il litro dell'ultimo anno.
const averageJourney = must(journey(euroJourney, "average", "average", journeyYear), "viaggio dello stipendio medio");
const expectedCoins = allocateCoins(averageJourney).counts;
const expectedStairs = coinMilestones(allocateCoins(averageJourney));
const expectedLowGoods = allocateCoins(must(journey(euroJourney, "low", "average", journeyYear), "stipendio basso")).counts.goods;
const expectedHighGoods = allocateCoins(must(journey(euroJourney, "high", "average", journeyYear), "stipendio alto")).counts.goods;
const expectedCarts = basketComparison(euroJourney, "average", journeyYear);
const expectedLitre = must(latestLitre(euroJourney), "litro dell'ultimo anno");

interface AnswerParts {
  readonly label: string;
  readonly value: string;
}

// Le due parti della risposta della scheda leggera: che cosa misura (span) e la cifra (b).
async function answerOf(page: Page, id: JourneyCardId): Promise<AnswerParts> {
  const parts = await page
    .locator(`#${id} .playground-answer > div`)
    .first()
    .evaluate(element => ({
      label: element.querySelector(":scope > span")?.textContent ?? "",
      value: element.querySelector(":scope > b")?.textContent ?? ""
    }));
  return { label: plain(parts.label), value: plain(parts.value) };
}

interface ReadoutParts {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}

// Le cifre di contorno nei dettagli: che cosa misura (span), la cifra (b), la nota (small).
async function readoutsOf(locator: Locator): Promise<readonly ReadoutParts[]> {
  const items = await locator.evaluateAll(elements =>
    elements.map(element => ({
      label: element.querySelector(":scope > span")?.textContent ?? "",
      value: element.querySelector(":scope > b")?.textContent ?? "",
      note: element.querySelector(":scope > small")?.textContent ?? ""
    }))
  );
  return items.map(item => ({ label: plain(item.label), value: plain(item.value), note: plain(item.note) }));
}

// Una riga della scala della prima scheda: una tappa (quello che spende l'azienda, il lordo, il
// netto, la spesa nel carrello: nome, cifra e barra) o un'uscita fra due tappe (nome e cifra col meno).
interface JourneyStairRow {
  readonly kind: "tappa" | "uscita";
  readonly id: string;
  readonly name: string;
  readonly value: number;
  // La barra in percento del suo binario; null per un'uscita, che non ha barra.
  readonly bar: number | null;
}

async function journeyStairs(page: Page): Promise<readonly JourneyStairRow[]> {
  const rows = await page.locator("#journey-coins .journey-stairs > li").evaluateAll(items =>
    items.map(item => {
      const stair = item.classList.contains("journey-stair");
      const track = item.querySelector(".bar-row-track")?.getBoundingClientRect().width ?? 0;
      const bar = item.querySelector(".bar-row-bar")?.getBoundingClientRect().width ?? 0;
      return {
        stair,
        id: item.getAttribute(stair ? "data-milestone" : "data-step") ?? "",
        name: (stair ? item.querySelector(".bar-row-name") : item.querySelector("span"))?.textContent ?? "",
        figure: (stair ? item.querySelector(".bar-row-figure") : item.querySelector("b"))?.textContent ?? "",
        bar: stair && track > 0 ? (bar / track) * 100 : null
      };
    })
  );
  return rows.map(item => ({ kind: item.stair ? "tappa" : "uscita", id: item.id, name: plain(item.name), value: italianNumber(item.figure), bar: item.bar }));
}

function stairOf(rows: readonly JourneyStairRow[], id: string): JourneyStairRow {
  return must(
    rows.find(item => item.id === id),
    `riga «${id}» della scala`
  );
}

async function openCardDetails(page: Page, id: JourneyCardId): Promise<void> {
  const details = page.locator(`#${id}-details`);
  if (!(await details.evaluate(element => element instanceof HTMLDetailsElement && element.open))) await toggleSummary(details);
}

async function allText(page: Page): Promise<string> {
  await openAllDetails(page);
  return normalizeText(await page.locator("main").innerText());
}

// L'anno del litro sta nell'etichetta della risposta: «Benzina, 2025, media dell’anno».
async function fuelYearShown(page: Page): Promise<number> {
  const { label } = await answerOf(page, "journey-fuel");
  return Number(must(/^Benzina, (\d{4}), media/.exec(label), `anno nella risposta della benzina: ${label}`)[1]);
}

for (const lang of LANGS_BOTH) {
  check(run, "VIA-01", `l'h1 è la domanda; nel menu la pagina sta nel gruppo «Dove ti collochi?» accanto a Le mie tasse (${lang})`, async ({ open }) => {
    const page = await open(JOURNEY, { lang, width: 1280, height: 900 });
    const expected =
      lang === "it"
        ? "La tua azienda spende 100 euro per te. Quanti diventano spesa nel carrello?"
        : "Your employer spends 100 euros on you. How many end up as shopping in your cart?";
    const screen = await firstScreen(page);
    assert.equal(screen.h1, screen.menuQuestion, "l'h1 è la domanda del menu");
    assert.equal(screen.h1, expected);
    const hrefs = await page.locator("#nav-group-tu a").evaluateAll(links => links.map(link => link.getAttribute("href") ?? ""));
    const prefix = lang === "it" ? "" : "/en";
    const tax = hrefs.indexOf(`${prefix}/le-mie-tasse`);
    const journeyIndex = hrefs.indexOf(`${prefix}${JOURNEY}`);
    assert.ok(tax >= 0 && journeyIndex >= 0, `nel gruppo: ${hrefs.join(", ")}`);
    assert.equal(Math.abs(tax - journeyIndex), 1, "accanto a Le mie tasse");
    const label = await page.locator('.nav-group-toggle[aria-controls="nav-group-tu"] .nav-group-label').innerText();
    assert.equal(plain(label), lang === "it" ? "Dove ti collochi?" : plain(label));
  });
}

check(
  run,
  "VIA-02",
  "la prima frase: quanti dei 100 euro spesi dall'azienda diventano spesa nel carrello, poi il netto sul conto e IVA e accise",
  async ({ open }) => {
    const page = await open(JOURNEY);
    const sentence = await textOf(page, "[data-euro-lead]");
    // La risposta apre la frase, in grassetto (D33: scritta nell'HTML); poi la cifra che il lettore
    // conosce, il netto sul conto, e quello che il netto perde alla cassa.
    const found = must(
      /^(\d+) su 100 finiscono nel carrello\. Sul tuo conto ne arrivano (\d+); (\d+) sono IVA e accise in quello che compri\.$/.exec(sentence),
      `frase: ${sentence}`
    );
    assert.match(
      await textOf(page, '[data-euro-lead] b[data-lead="euro-journey"]'),
      /^\d+ su 100 finiscono nel carrello\.$/,
      "la risposta, in grassetto, apre la frase"
    );
    const [goods, net, consumption] = [Number(found[1]), Number(found[2]), Number(found[3])];
    assert.equal(goods, expectedCoins.goods, "la spesa nel carrello dello stipendio medio, dal modello");
    assert.equal(net, expectedStairs.net, "il netto sul conto, dal modello");
    assert.equal(consumption, expectedCoins.consumption, "IVA e accise, dal modello");
    assert.equal(net - consumption, goods, "il netto meno IVA e accise fa la spesa nel carrello");
    const stairs = await journeyStairs(page);
    assert.equal(stairOf(stairs, "cart").value, goods, "la prima scheda dice lo stesso carrello");
    assert.equal(stairOf(stairs, "net").value, net, "la prima scheda dice lo stesso netto");
    // Il carrello non è denaro ricevuto: la frase non dice che «arrivano» 45 euro.
    assert.ok(!new RegExp(`arrivano ${goods}\\b|${goods} (euro )?arrivano`).test(sentence), `frase: ${sentence}`);
  }
);

check(run, "VIA-03", "il lettore non scrive nulla: un'unità sola, nessun comando sopra le figure, l'ultimo anno pubblicato", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(JOURNEY, { lang });
    await openAllDetails(page);
    assert.equal(await page.locator("main input, main textarea, main select, main form").count(), 0, `${lang}: campi o moduli`);
    // D38: nessun comando sopra la figura; i pulsanti stanno solo nei dettagli («Condividi»).
    const controls = await page
      .locator(`${JOURNEY_CARDS} :is(button, select, [role="tab"], [role="radio"])`)
      .evaluateAll(nodes => nodes.filter(node => node.closest("details") === null).map(node => node.textContent.trim()));
    assert.deepEqual(controls, [], `${lang}: comandi fuori dai dettagli`);
    assert.equal(await page.locator("button[data-case], [data-play]").count(), 0, `${lang}: «Chi lavora» e l'animazione sono stati tolti`);
    if (lang === "it") {
      assert.match(
        (await answerOf(page, "journey-coins")).label,
        new RegExp(`, ${journeyYear}: spesa nel carrello su 100 euro che l’azienda spende per te$`),
        "l'ultimo anno pubblicato"
      );
    }
    assert.ok((await card(page, 0).innerText()).includes("100"), "100 € spesi dall'azienda");
  }
});

check(
  run,
  "VIA-04",
  "le tre schede leggere: domanda, una cifra, figura, didascalia, un solo «Dettagli, metodo e fonte» con metodo, fonte ↗ e «Condividi»; ogni calcolo del portale è etichettato",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    assert.deepEqual(await page.locator(JOURNEY_CARDS).evaluateAll(cards => cards.map(item => item.id)), [...JOURNEY_CARD_IDS], "le tre schede, nell'ordine");
    const figures = [".journey-stair", "[data-carts] .journey-cart-row", ".journey-litre-track"];
    for (const [index, id] of JOURNEY_CARD_IDS.entries()) {
      const one = card(page, index);
      const name = `scheda ${index + 1} (${id})`;
      assert.ok(await one.evaluate(element => element.classList.contains("playground-light")), `${name}: scheda leggera`);
      assert.ok((await one.locator(".playground-head h2").innerText()).length > 0, `${name}: la domanda`);
      const answer = await answerOf(page, id);
      assert.ok(answer.label !== "" && answer.value !== "", `${name}: la risposta (${answer.label} · ${answer.value})`);
      assert.ok((await one.locator(figures[index] ?? "").count()) >= 1, `${name}: la figura`);
      assert.equal(await one.locator(":scope > p.card-caption").count(), 1, `${name}: una didascalia`);
      assert.equal(await one.locator("details").count(), 1, `${name}: un solo dettaglio`);
      assert.equal(plain(await one.locator("details.card-details > summary").innerText()), "Dettagli, metodo e fonte", `${name}: «Dettagli, metodo e fonte»`);
    }
    await openAllDetails(page);
    for (const [index, id] of JOURNEY_CARD_IDS.entries()) {
      const foot = card(page, index).locator("details.card-details .playground-foot");
      assert.match(plain(await foot.innerText()), /Fonte: .+↗/, `${id}: la fonte con il suo link`);
      assert.equal(plain(await foot.locator("[data-share]").innerText()), "Condividi", `${id}: «Condividi»`);
      assert.match(plain(await card(page, index).innerText()), /portale/, `scheda ${index + 1}: nessuna etichetta «portale»`);
    }
  }
);

for (const theme of THEMES_BOTH) {
  check(
    run,
    "VIA-06",
    `prima scheda (${theme}): la scala da 100 al carrello passando per lordo e netto, le uscite fra le tappe, la risposta, gli altri stipendi, i dettagli, il carrello nel colore della risposta`,
    async ({ open }) => {
      const page = await open(JOURNEY, { theme });
      const stairs = await journeyStairs(page);
      // Quattro tappe e, fra una e l'altra, le uscite che le separano, nell'ordine del viaggio.
      assert.deepEqual(
        stairs.map(item => `${item.kind} ${item.id}`),
        ["tappa company", "uscita employer", "tappa gross", "uscita employee", "uscita incomeTax", "tappa net", "uscita consumption", "tappa cart"]
      );
      assert.deepEqual(
        stairs.map(item => item.name),
        [
          "L’azienda spende per te",
          "contributi che versa l’azienda",
          "Il tuo lordo in busta paga",
          "contributi che versi tu",
          "imposte sul tuo reddito",
          "Il tuo netto, sul conto",
          "IVA e accise in quello che compri",
          "Spesa nel carrello"
        ]
      );
      // Le cifre sono quelle del modello: le tappe intere, le uscite col meno.
      for (const id of ["company", "gross", "net", "cart"] as const) assert.equal(stairOf(stairs, id).value, expectedStairs[id], `${id}: la tappa del modello`);
      for (const id of ["employer", "employee", "incomeTax", "consumption"] as const)
        assert.equal(stairOf(stairs, id).value, -expectedCoins[id], `${id}: l'uscita del modello, col meno`);
      // La scala torna con le sue sottrazioni, riga per riga: ogni tappa è la precedente più le uscite
      // (negative) che stanno in mezzo; si parte da 100 e si arriva alla risposta.
      let running = 0;
      for (const item of stairs) {
        if (item.kind === "uscita") running += item.value;
        else {
          if (item.id !== "company") assert.equal(item.value, running, `${item.id}: ${item.value} contro ${running} dalle righe sopra`);
          running = item.value;
        }
      }
      assert.equal(stairOf(stairs, "company").value, 100, "si parte da 100");
      // Ogni barra è lunga quanto la sua cifra, sul binario di 100.
      for (const item of stairs.filter(row => row.kind === "tappa")) {
        const bar = must(item.bar, `${item.id}: la barra`);
        assert.ok(Math.abs(bar - item.value) <= 0.6, `${item.id}: barra al ${bar.toFixed(1)}% per ${item.value}`);
      }
      // Che cosa sono i 100: detto sotto la prima barra, con parole semplici.
      assert.equal(
        await textOf(page, '#journey-coins .journey-stair[data-milestone="company"] .journey-stair-note'),
        "il tuo lordo più i contributi che versa lei"
      );
      const goods = stairOf(stairs, "cart").value;
      const answer = await answerOf(page, "journey-coins");
      assert.equal(answer.label, `Stipendio medio, ${journeyYear}: spesa nel carrello su 100 euro che l’azienda spende per te`);
      assert.equal(answer.value, `${goods} su 100`);
      // Una riga sotto: gli stipendi basso e alto, sulla stessa scala; di chi si parla, l'ipotesi
      // (tutto il netto speso nella spesa media) e il calcolo del portale.
      const caption = await textOf(page, "#journey-coins .card-caption");
      // Integrazione aaf06e26: «Stipendio basso: 52 su 100. Stipendio alto: 39.».
      assert.ok(caption.startsWith(`Stipendio basso: ${expectedLowGoods} su 100. Stipendio alto: ${expectedHighGoods}.`), `didascalia: ${caption}`);
      assert.ok(expectedLowGoods > goods && goods > expectedHighGoods, "il basso ne porta di più nel carrello, l'alto di meno");
      assert.match(caption, /Lavoratore single che spende tutto il netto nella spesa media/);
      assert.match(caption, /calcolo del portale su dati Eurostat/);
      // Fuori dai dettagli la scheda non usa il nome tecnico né l'astrazione di prima.
      const closed = plain(await card(page, 0).innerText());
      assert.ok(!/costo del lavoro|euro di lavoro|del tuo lavoro/i.test(closed), `scheda chiusa: ${closed}`);
      await openCardDetails(page, "journey-coins");
      // I dettagli aprono dicendo dove vanno i contributi e le imposte: la pagina spiega, non giudica.
      const texts = (await page.locator("#journey-coins-details .card-details-body > p.card-method-text").allInnerTexts()).map(plain);
      assert.match(
        must(texts[0], "prima riga dei dettagli"),
        /^I contributi, i tuoi e quelli dell’azienda, non spariscono: .*pensioni.*\. Le imposte pagano i servizi pubblici\.$/
      );
      // Poi che cosa sono i 100 euro, che il netto è quello che arriva sul conto e che il carrello
      // non è denaro ricevuto, con l'ipotesi del calcolo.
      const explained = must(texts[1], "seconda riga dei dettagli");
      assert.match(explained, /^I 100 euro sono tutto quello che l’azienda spende per te: il tuo stipendio lordo più i contributi che versa lei\./);
      assert.match(explained, /Il netto è quello che arriva sul tuo conto\./);
      assert.match(explained, /La spesa nel carrello non sono soldi che ricevi: .*se spendi tutto il netto nella spesa media, tolte IVA e accise/);
      // La scoperta sta nelle due cifre di contorno, dentro i dettagli.
      const readout = await readoutsOf(page.locator("[data-coins-readout] > div"));
      assert.equal(readout.length, 2);
      const [perEuro, perGross] = [must(readout[0], "per 1 euro"), must(readout[1], "per 100 euro di lordo")];
      assert.equal(perEuro.label, "Per mettere 1 euro di spesa nel carrello");
      assert.equal(perEuro.note, "è quanto deve spendere l’azienda per te");
      // La scala è arrotondata all'intero: il costo si calcola sulla quota esatta, fra goods ± 0,5.
      const cost = italianNumber(must(/^([\d,]+) €$/.exec(perEuro.value), `costo: ${perEuro.value}`)[1] ?? "");
      assert.ok(cost >= 100 / (goods + 0.5) - 0.01 && cost <= 100 / (goods - 0.5) + 0.01, `costo ${cost} contro ${100 / goods}`);
      // La lettura al contrario: per 100 euro di lordo, quanto spende l'azienda (dal modello).
      assert.equal(perGross.label, "Per 100 euro di lordo in busta paga");
      assert.equal(perGross.note, "è quanto spende l’azienda: il tuo lordo più i contributi che versa lei");
      const company = italianNumber(must(/^(\d+) euro$/.exec(perGross.value), `per 100 di lordo: ${perGross.value}`)[1] ?? "");
      assert.equal(company, Math.round(companyPerGross(averageJourney)), "quanto spende l'azienda per 100 euro di lordo");
      const gross = stairOf(stairs, "gross").value;
      assert.ok(company >= 10_000 / (gross + 0.5) - 0.5 && company <= 10_000 / (gross - 0.5) + 0.5, `${company} contro un lordo di ${gross} su 100`);
      // Il nome tecnico resta una volta sola, nel metodo; IVA e accise sono una stima del portale.
      const method = plain(await page.locator("#journey-coins-details .playground-foot").innerText());
      assert.match(method, /una stima del portale/);
      assert.match(method, /Quello che l’azienda spende per te \(per Eurostat è il costo del lavoro\)/);
      const opened = plain(await card(page, 0).innerText());
      assert.equal(opened.split(/costo del lavoro/i).length - 1, 1, "«costo del lavoro» una volta sola, nel metodo");
      const bar = page.locator('#journey-coins .journey-stair[data-milestone="cart"] .bar-row-bar');
      assert.equal(
        await bar.evaluate(element => getComputedStyle(element).backgroundColor),
        await themeColor(page, "--primary"),
        "la barra del carrello ha il colore della risposta"
      );
      assert.equal(await colorOf(page.locator('#journey-coins .journey-stair[data-milestone="cart"] .bar-row-figure')), await themeColor(page, "--primary"));
    }
  );
}

check(run, "VIA-08", "lo scontrino in euro e il giorno di liberazione stanno nei dettagli della prima scheda, per lo stipendio medio", async ({ open }) => {
  const page = await open(JOURNEY, { width: 390 });
  assert.ok(!(await isShown(page.locator("[data-receipt]"))), "chiusi all'arrivo");
  await openCardDetails(page, "journey-coins");
  assert.match(await textOf(page, "[data-receipt] caption"), new RegExp(`^Lo scontrino del tuo euro: stipendio medio, ${journeyYear}`));
  assert.ok(await isShown(page.locator("[data-receipt] table")), "lo scontrino si vede");
  // Lo scontrino usa gli stessi nomi della scala: quello che spende l'azienda, il lordo, la spesa nel carrello.
  const receiptRows = (await page.locator("[data-receipt] tbody th").allInnerTexts()).map(plain);
  assert.equal(receiptRows[0], "Quello che l’azienda spende per te");
  for (const name of [
    "Contributi che versa l’azienda",
    "Il tuo lordo in busta paga",
    "Contributi che versi tu",
    "Imposte sul tuo reddito",
    "Spesa nel carrello"
  ])
    assert.ok(receiptRows.includes(name), `${name}: ${receiptRows.join(" · ")}`);
  assert.match(await textOf(page, "[data-calendar] .journey-calendar-title"), /^Il giorno di liberazione: \d+ \p{L}+/u);
  assert.ok(await isShown(page.locator("[data-calendar]")), "il giorno di liberazione si vede");
});

check(
  run,
  "VIA-09",
  "carrelli dal più al meno (pane e latte in cima, benzina in fondo), senza la parte uguale disegnata; contributi e imposte nella didascalia; tabella e metodo nei dettagli",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 390 });
    const rows = await page.locator("[data-carts] .journey-cart-row").evaluateAll(items =>
      items.map(item => ({
        name: item.querySelector(".bar-row-name")?.textContent ?? "",
        value: item.querySelector(".bar-row-figure")?.textContent ?? "",
        bars: item.querySelectorAll(".bar-row-bar").length
      }))
    );
    assert.equal(rows.length, 5);
    // D38: niente segmento vuoto per contributi e imposte, una barra sola per carrello.
    assert.equal(await page.locator("[data-carts] .is-withheld").count(), 0, "nessun segmento per la parte uguale");
    assert.ok(
      rows.every(row => row.bars === 1),
      "una barra per carrello"
    );
    const names = rows.map(row => plain(row.name));
    assert.ok(names.includes("Benzina") && names.includes("Pane e latte"));
    const values = rows.map(row => italianNumber(row.value));
    assert.deepEqual(
      values,
      expectedCarts.carts.map(cart => Math.round(cart.goods * 10) / 10),
      "i carrelli del modello, nell'ordine"
    );
    assert.equal(values[0], Math.max(...values), "in cima il carrello in cui arriva di più (pane e latte)");
    assert.equal(values.at(-1), Math.min(...values), "in fondo quello in cui arriva meno (benzina)");
    assert.deepEqual(
      [...values].sort((a, b) => b - a),
      values,
      "in ordine decrescente"
    );
    // La risposta dice la forbice: dal più pieno al meno pieno.
    const answer = await answerOf(page, "journey-carts");
    assert.deepEqual(numbersIn(answer.value), [Math.max(...values), Math.min(...values)], `risposta: ${answer.value}`);
    assert.match(answer.value, /^Da [\d,]+ € con pane e latte a [\d,]+ € con la benzina$/);
    // Contributi e imposte, uguali in ogni carrello, nella didascalia.
    const caption = await textOf(page, "#journey-carts .card-caption");
    assert.match(caption, /Contributi e imposte \([\d,]+ €\), uguali per tutti, non sono disegnati\./);
    assert.equal(italianNumber(await textOf(page, '[data-lead="carts-withheld"]')), Math.round(expectedCarts.withheld * 10) / 10);
    await openCardDetails(page, "journey-carts");
    assert.equal(await page.locator("[data-carts-table] table").count(), 1, "la tabella");
    assert.equal(await isShown(page.locator("[data-carts-table] table")), true);
    assert.ok(await isShown(page.locator("[data-carts-method]")), "il metodo");
  }
);

check(run, "VIA-10", "benzina: tasse sul litro in euro sul prezzo, la parte di IVA sull'accisa, accisa e IVA divise dal portale", async ({ open }) => {
  const page = await open(JOURNEY);
  // La risposta della scheda leggera: «Benzina, 2025, media dell’anno» · «1,03 € di tasse su 1,73 €».
  const answer = await answerOf(page, "journey-fuel");
  assert.equal(answer.label, `Benzina, ${expectedLitre.year}, media dell’anno`);
  const found = must(/^([\d,]+) € di tasse su ([\d,]+) €$/.exec(answer.value), `risposta: ${answer.value}`);
  const taxes = italianNumber(must(found[1], "tasse"));
  const price = italianNumber(must(found[2], "prezzo"));
  assert.equal(taxes, Math.round(expectedLitre.litre.taxes * 100) / 100, "le tasse del modello");
  assert.equal(price, Math.round(expectedLitre.litre.price * 100) / 100, "il prezzo del modello");
  // La barra: la parte delle tasse è larga quanto la loro quota del prezzo.
  const share = await page
    .locator("[data-litre-taxes]")
    .evaluate(element => (element instanceof HTMLElement ? Number.parseFloat(element.style.width) : Number.NaN));
  assert.ok(Math.abs(share - (taxes / price) * 100) <= 0.8, `barra delle tasse al ${share}% contro ${((taxes / price) * 100).toFixed(1)}%`);
  assert.match(await textOf(page, "#journey-fuel .card-caption"), /La divisione fra accisa e IVA è del portale\./);
  await openCardDetails(page, "journey-fuel");
  assert.match(
    await textOf(page, "[data-fuel-aha]"),
    /^Accisa [\d,]+ €, IVA [\d,]+ €: e [\d,]+ € di quell’IVA si pagano sull’accisa, una tassa sulla tassa\.$/
  );
  const parts = (await page.locator("[data-litre] .journey-litre-parts li b").allInnerTexts()).map(italianNumber);
  assert.equal(parts.length, 4);
  assert.ok(Math.abs(parts.reduce((sum, part) => sum + part, 0) - price) <= 0.03, `le parti ${parts.join("+")} sommano al prezzo ${price}`);
  assert.ok(Math.abs(parts.slice(1).reduce((sum, part) => sum + part, 0) - taxes) <= 0.03, "accisa e le due IVA sono le tasse");
});

check(
  run,
  "VIA-11",
  "nei dettagli della benzina, toccare un anno sul grafico cambia la risposta e il litro; l'ultima settimana del Bollettino e la tabella",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    await openCardDetails(page, "journey-fuel");
    const chart = page.locator("[data-fuel-chart]");
    await chart.waitFor();
    await page.waitForFunction(() => document.querySelector("[data-fuel-chart]")?.getAttribute("role") === "slider");
    const latestYear = await fuelYearShown(page);
    const litre = await textOf(page, "[data-litre]");
    // Il grafico sta in fondo ai dettagli, sotto la piega: va portato in vista prima di toccarlo.
    await chart.scrollIntoViewIfNeeded();
    await settle(page);
    const box = await boxOf(chart);
    await page.mouse.click(box.left + box.width * 0.2, box.top + box.height / 2);
    await settle(page);
    const early = await fuelYearShown(page);
    assert.ok(early < latestYear, `toccando a sinistra l'anno passa da ${latestYear} a ${early}`);
    assert.notEqual(await textOf(page, "[data-litre]"), litre, "il litro dei dettagli cambia");
    await page.mouse.click(box.left + box.width * 0.6, box.top + box.height / 2);
    await settle(page);
    const middle = await fuelYearShown(page);
    assert.ok(middle > early, `più a destra anno più alto: ${early} poi ${middle}`);
    // L'ultima settimana del Bollettino è la cifra di contorno dei dettagli.
    const latest = must((await readoutsOf(page.locator("[data-fuel-readout] > div")))[0], "ultima settimana");
    assert.match(latest.label, /^Ultima settimana pubblicata, \d{1,2}°? \p{L}+ \d{4}$/u, `etichetta: ${latest.label}`);
    assert.match(latest.value, /^[\d,]+ € al litro$/);
    assert.match(latest.note, /^di cui [\d,]+ € di tasse$/);
    assert.equal(await page.locator("[data-fuel-table] table").count(), 1, "la tabella");
  }
);

check(
  run,
  "VIA-12",
  "la serie dal primo anno sta nei dettagli della prima scheda: grafico, tabella con le interruzioni, il cambio di modello nel metodo",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    const startYear = euroJourney.coverage.startYear;
    const firstBreak = Math.min(...euroJourney.coverage.breakYears);
    await openCardDetails(page, "journey-coins");
    assert.ok(
      (await page.locator("#journey-coins-details h3.card-details-title").allInnerTexts()).map(plain).includes(`Dal ${startYear} a oggi`),
      `il titolo «Dal ${startYear} a oggi»`
    );
    await page.waitForFunction(() => (document.querySelector("[data-history-chart]")?.getBoundingClientRect().height ?? 0) > 100);
    assert.ok((await boxOf(page.locator("[data-history-chart]"))).height > 100, "il grafico ha altezza");
    const yearsInTable = await page.locator("[data-history-table] tbody th").evaluateAll(cells => cells.map(cell => cell.textContent.trim()));
    assert.ok(yearsInTable.includes(String(startYear)) || yearsInTable.includes(`${startYear} (b)`), `il primo anno nella tabella: ${yearsInTable.join(", ")}`);
    assert.ok(
      yearsInTable.some(year => year.startsWith(String(journeyYear))),
      "l'ultimo anno nella tabella"
    );
    for (const year of euroJourney.coverage.breakYears.filter(item => item >= startYear && item <= journeyYear))
      assert.ok(yearsInTable.includes(`${year} (b)`), `il ${year} segnato come interruzione`);
    // Il metodo, nel piede dei dettagli: OCSE fino a prima dell'interruzione, poi EUROMOD, linea tratteggiata.
    const method = plain(await page.locator("#journey-coins-details .playground-foot").innerText());
    assert.match(method, /OCSE/);
    assert.match(method, /EUROMOD/);
    assert.match(method, new RegExp(String(firstBreak)));
    assert.match(method, /linea tratteggiata/);
  }
);

check(
  run,
  "VIA-14",
  "«Le aliquote di legge e i dati della pagina» e il metodo nei dettagli: fonte e calcolo del portale, ogni aliquota con la sua norma e il link a Normattiva (in vigore al 31 dicembre 2025) o EUR-Lex",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    await openAllDetails(page);
    const laws = page.locator("#journey-laws-more");
    assert.equal(plain(await laws.locator("summary").first().innerText()), "Le aliquote di legge e i dati della pagina");
    // Che cosa è della fonte e che cosa è calcolo del portale: nel metodo della prima scheda.
    const method = plain(await page.locator("#journey-coins-details .playground-foot").innerText());
    assert.match(method, /una stima del portale/);
    assert.match(method, /sono di Eurostat/);
    // Le norme: l'elenco in fondo alla pagina e quelle citate nel metodo della benzina. I dati della
    // pagina (/data/) e le fonti statistiche non sono norme.
    const links = await page
      .locator("#journey-laws-more a, #journey-fuel-details .playground-foot a")
      .evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
    const legal = links.filter(href => href.startsWith("https://") && !href.includes("eurostat") && !href.includes("energy.ec.europa.eu"));
    // Le aliquote IVA dell'elenco, una norma ciascuna, più le due norme del metodo della benzina
    // (D38 ha tolto la scheda del risparmio, con le sue aliquote sugli interessi).
    const rateCount = euroJourney.rates.vatStandard.length + euroJourney.rates.vatReduced.length + euroJourney.rates.vatSuperReduced.length;
    assert.ok(legal.length >= rateCount + 2, `${legal.length} collegamenti alle norme, attesi almeno ${rateCount + 2}`);
    for (const href of legal) {
      const url = new URL(href);
      assert.ok(url.hostname === "www.normattiva.it" || url.hostname === "eur-lex.europa.eu", `${href} non è su Normattiva o EUR-Lex`);
      if (url.hostname === "www.normattiva.it") assert.ok(href.includes("vig=2025-12-31"), `${href}: manca la versione in vigore al 31 dicembre 2025`);
    }
    const rates = (await laws.locator("li").allInnerTexts()).map(plain);
    assert.equal(rates.length, rateCount, `${rates.length} aliquote nell'elenco`);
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
    // Le didascalie della scheda leggera e dei suoi dettagli: la riga sotto la figura, le note delle
    // cifre di contorno, le didascalie delle tabelle, il testo del metodo.
    for (const selector of [
      ".card-caption",
      ".card-method-text",
      ".playground-readout small",
      ".scroll-table-caption",
      ".journey-receipt-note",
      ".journey-stair-note",
      ".journey-cut"
    ]) {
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

// Dopo D38 la scelta del lettore che resta sulla pagina è l'anno del litro, toccato sul grafico dei
// dettagli della benzina: sta nell'indirizzo (?anno=, D30) e passa alla pagina inglese.
toConfirm(
  run,
  "VIA-16",
  "premere EN dopo aver scelto un anno sul grafico della benzina: l'anno sta nell'indirizzo (?anno=, D30) e la pagina inglese riparte da lì",
  async ({ open, observe }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    await openCardDetails(page, "journey-fuel");
    await page.waitForFunction(() => document.querySelector("[data-fuel-chart]")?.getAttribute("role") === "slider");
    await page.locator("[data-fuel-chart]").scrollIntoViewIfNeeded();
    await settle(page);
    const box = await boxOf(page.locator("[data-fuel-chart]"));
    await page.mouse.click(box.left + box.width * 0.2, box.top + box.height / 2);
    await settle(page);
    const picked = await fuelYearShown(page);
    assert.equal(new URL(page.url()).search, `?anno=${picked}`, "la scelta del lettore è nell'indirizzo");
    await page.locator('.lang-toggle a[hreflang="en"]').click();
    await page.waitForURL(url => url.pathname === `/en${JOURNEY}`);
    await page.waitForSelector("#journey-fuel-details");
    await settle(page);
    const url = new URL(page.url());
    observe("indirizzo", `${url.pathname}${url.search}${url.hash}`);
    const englishLabel = (await answerOf(page, "journey-fuel")).label;
    observe("risposta della benzina nella pagina inglese", englishLabel);
    assert.equal(url.search, `?anno=${picked}`, "la scelta passa alla pagina inglese con l'indirizzo");
    assert.ok(englishLabel.includes(String(picked)), `la pagina inglese riparte dal ${picked}: ${englishLabel}`);
    assert.equal(
      await page.locator("#journey-fuel-details").evaluate(element => element instanceof HTMLDetailsElement && element.open),
      true,
      "i dettagli della benzina si aprono da soli"
    );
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
check(
  run,
  "VIA-22",
  "mai «100 euro di lavoro» né il carrello come denaro che «arriva»: il nome tecnico «costo del lavoro» solo nel metodo (IT e EN)",
  async ({ open }) => {
    for (const lang of LANGS_BOTH) {
      const page = await open(JOURNEY, { lang });
      const closed = normalizeText(await page.locator("main").innerText());
      const text = await allText(page);
      if (lang === "it") {
        assert.ok(!/costo del lavoro/i.test(closed), "it: «costo del lavoro» fuori dai dettagli");
        assert.ok(!/euro di lavoro|euro del tuo lavoro|100 di lavoro/i.test(text), "it: «100 euro di lavoro»");
        assert.ok(!/arrivano nel carrello|arriva nel carrello/i.test(text), "it: il carrello non è denaro che arriva");
        assert.equal(text.split(/costo del lavoro/i).length - 1, 1, "it: il nome tecnico una volta sola, nel metodo");
      } else {
        assert.ok(!/labour cost/i.test(closed), "en: «labour cost» fuori dai dettagli");
        assert.ok(!/euros of (your )?work|of labour\b(?! cost)/i.test(text), "en: «100 euros of work»");
        assert.ok(!/reach(es|ing)? the (shopping )?cart/i.test(text), "en: il carrello non è denaro che arriva");
        assert.equal(text.split(/labour cost/i).length - 1, 1, "en: il nome tecnico una volta sola, nel metodo");
      }
    }
  }
);

//  - VIA-12: che il grafico segni l'interruzione del modello: si controlla il testo («linea tratteggiata»),
//    la tabella con «(b)» e la nota sul metodo, non i pixel del canvas.
// FINE-DEL-FILE
