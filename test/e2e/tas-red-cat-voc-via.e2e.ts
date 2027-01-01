// I controlli di docs/comportamento-atteso.md per cinque pagine: /le-mie-tasse (TAS), /redditi (RED),
// /catalogo (CAT), /vocabolario (VOC) e /viaggio-di-un-euro (VIA). Ogni test porta il codice del
// controllo. I numeri attesi si ricalcolano dagli snapshot di public/data/ (letti qui, con le guardie
// di src/site/types.ts) e dai calcoli puri del sito (taxes-model.ts, income-model.ts, budget-totals.ts), mai
// copiati a mano: la sincronizzazione della #34 e quelle future li cambiano.
//
// Quello che un browser non può verificare sta in fondo al file, in un commento, e nel rapporto.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page, Request, Route } from "playwright";
import { revenueCollectionTotals } from "../../src/site/budget-totals.ts";
import { must } from "../../src/site/errors.ts";
import { locateIncome, parseIncomeInput } from "../../src/site/income-classes.ts";
import { thresholdCounts, thresholdTexts } from "../../src/site/income-thresholds.ts";
import { ageRows, distributionFigures, drawnAgeShares, incomeTexts, placementText } from "../../src/site/income-model.ts";
import { EN } from "../../src/site/i18n/en.ts";
import {
  BASKET_IDS,
  OUTFLOW_IDS,
  PAGE_CASE,
  TABLE_CASE_IDS,
  basketTaxShare,
  countryShares,
  earningsFor,
  findCase,
  journey,
  roundedJourney,
  useShares
} from "../../src/site/euro-journey-model.ts";
import { estimateIrpef } from "../../src/site/irpef.ts";
import { placeTaxIncome, pairGroups, taxFigures, taxesTexts, taxPlacementText } from "../../src/site/taxes-model.ts";
import { translator } from "../../src/site/leads.ts";
import { numberFormat } from "../../src/site/text.ts";
import {
  isCatalogSnapshot,
  isEuroJourneySnapshot,
  isExecutionSnapshot,
  isIncomeSnapshot,
  isIrpefSnapshot,
  isInflationSnapshot,
  isWealthSnapshot,
  type Translate
} from "../../src/site/types.ts";
import {
  SITE_PAGES,
  blockSnapshot,
  check,
  firstScreen,
  horizontalOverflow,
  normalizeText,
  openAllDetails,
  assertCoinPiles,
  coinPilesShape,
  receiptLines,
  scaleBarRows,
  scrollToTop,
  settle,
  startE2E,
  toConfirm,
  type Lang,
  type Theme
} from "./harness.ts";
import { assertCrowdGrid, crowdGridShape } from "./harness-c.ts";
import { assertRankBars, rankBarsShape } from "./harness-d.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";
import { sourceSnapshots } from "../../scripts/build-sources.ts";
import { SOURCE_FAMILIES, SOURCE_PAGES, sourceRows, sourcesLead } from "../../src/site/sources-model.ts";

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

const catalog = await readSnapshot("catalog", isCatalogSnapshot);
const income = await readSnapshot("income", isIncomeSnapshot);
const irpef = await readSnapshot("irpef", isIrpefSnapshot);
const inflation = await readSnapshot("inflation", isInflationSnapshot);
const wealth = await readSnapshot("wealth", isWealthSnapshot);
const execution = await readSnapshot("execution", isExecutionSnapshot);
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
  return normalizeText(text.replaceAll("\u00a0", " "));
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
// Sul modello A2 dal 29 ottobre 2026 (consegna, «Le mie tasse»): l'IRPEF osservata nelle dichiarazioni,
// non il simulatore a scaglioni. Frasi e cifre attese escono da src/site/taxes-model.ts su irpef.json,
// come le scrive build-leads; la ricerca usa le stesse classi di /redditi (src/site/income-classes.ts).

const TAX = "/le-mie-tasse";
const TAX_QUESTION: Readonly<Record<Lang, string>> = {
  it: "Quanto pesa l’IRPEF sui redditi dichiarati?",
  en: "How much of declared income goes to IRPEF?"
};
const TAX_STEPS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["Cambia con il reddito?", "Da chi viene l’IRPEF?", "Quant’è l’IRPEF di chi ha un reddito come il tuo?"],
  en: ["Does it change with income?", "Who does IRPEF come from?", "How much is IRPEF for people with an income like yours?"]
};
const TAX_TRANSLATE: Readonly<Record<Lang, Translate>> = { it: translator({}), en: translator(EN) };
const TAX_LOCALE: Readonly<Record<Lang, string>> = { it: "it-IT", en: "en-GB" };

function taxText(lang: Lang, key: string): string {
  const texts = must(taxesTexts(TAX_TRANSLATE[lang], TAX_LOCALE[lang], irpef), "testi di /le-mie-tasse");
  return plain(must(texts[key], `testo ${key}`));
}

async function searchTax(page: Page, text: string): Promise<string> {
  const field = page.locator("#tax-search-amount");
  await field.fill(text);
  await field.press("Enter");
  await settle(page);
  return plain(await page.locator("#tax-search-result").innerText());
}

// I riquadri di quadratini di una scheda: quanti posti ha ognuno e quanti sono pieni.
async function unitGrids(card: Locator): Promise<readonly { places: number; filled: number }[]> {
  return card.locator(".unit-grid").evaluateAll(nodes =>
    nodes.map(node => {
      const grid = node.getBoundingClientRect();
      const lines = [...node.querySelectorAll(".unit-row")].map(row => row.getBoundingClientRect());
      const fills = [...node.querySelectorAll(".unit-fill")].map(fill => fill.getBoundingClientRect());
      return {
        places: lines.reduce((sum, row) => sum + Math.round((row.width / grid.width) * 25), 0),
        filled: fills.reduce((sum, fill) => sum + Math.round((fill.width / grid.width) * 25), 0)
      };
    })
  );
}

for (const lang of LANGS_BOTH) {
  check(run, "TAS-01", `l'h1 è la domanda dell'IRPEF, uguale al menu (${lang})`, async ({ open }) => {
    const page = await open(TAX, { lang });
    const screen = await firstScreen(page);
    assert.equal(screen.h1, TAX_QUESTION[lang]);
    assert.equal(screen.menuQuestion, TAX_QUESTION[lang]);
    assert.equal(await servedText(page, "main h1"), TAX_QUESTION[lang], "nell'HTML servito");
  });

  check(run, "TAS-26", `la prima frase dice quanti euro di IRPEF su 100 di reddito dichiarato, già nell'HTML (${lang})`, async ({ open }) => {
    const page = await open(TAX, { lang });
    const expected = taxText(lang, "tax-lead");
    assert.ok(expected.includes(String(irpef.taxYear)), expected);
    assert.equal(await servedText(page, "#tasse-intro-answer"), expected, "la frase è già nell'HTML servito");
    assert.equal(plain(await page.locator("#tasse-intro-answer").innerText()), expected, "e a dati arrivati resta la stessa");
  });

  check(run, "TAS-27", `quattro domande in ordine, nessuna scheda scura, «Continua» verso /redditi (${lang})`, async ({ open }) => {
    const page = await open(TAX, { lang, width: 1280, height: 900 });
    assert.deepEqual(
      (await page.locator("main .thread-question").allInnerTexts()).map(plain),
      [1, 2, 3, 4].map(n => (lang === "it" ? `Domanda ${String(n)} di 4` : `Question ${String(n)} of 4`))
    );
    assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(plain), TAX_STEPS[lang]);
    assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
    assert.equal(await page.locator("p.next-chapter a").getAttribute("href"), lang === "it" ? "/redditi" : "/en/redditi");
  });
}

check(run, "TAS-28", "domanda 1: il rapporto sulla riga TOTALE come 100 quadratini, i due totali e i limiti nei dettagli", async ({ open }) => {
  const page = await open(TAX, { width: 390, height: 844 });
  const card = page.locator("#classe");
  const figures = must(taxFigures(irpef), "cifre");
  // La frase d'apertura ha già la cifra: la scheda la disegna e non la ripete in grande.
  assert.equal(await card.locator(".playground-answer").count(), 0, "nessuna cifra grande che ripete la frase");
  assert.equal(await card.locator(".bar-row, .card-callout, .card-caption").count(), 0, "nessuna fila di barre, nessun richiamo, nessuna didascalia");
  assert.equal(plain(await card.locator(".unit-key").innerText()), "100 quadratini: 100 euro di reddito dichiarato. Quelli pieni: l’IRPEF.");
  assert.deepEqual(await unitGrids(card), [{ places: 100, filled: Math.round(figures.ratio) }], "i quadrati pieni sono il rapporto arrotondato all'unità");
  assert.equal(await card.locator(".unit-block.is-answer").count(), 1);
  // I due totali, il metodo e i limiti stanno nei dettagli.
  const totals = card.locator('[data-lead="tax-totals-note"]');
  assert.equal(await isShown(totals), false, "i totali stanno nei dettagli");
  await openAllDetails(page);
  assert.equal(plain(await totals.innerText()), taxText("it", "tax-totals-note"));
  assert.match(plain(await card.locator(".card-details").innerText()), /non è il gettito incassato dallo Stato.*non calcola le tasse di nessuno/s);
  assert.equal(await card.locator('.card-details a[href="/vocabolario#irpef"]').count(), 1, "«IRPEF» porta al vocabolario");
  assert.equal(await card.locator('[data-irpef-table="totals"] tbody tr').count(), 4);
  assert.match(plain(await card.locator('[data-lead="tax-totals-rounding"]').innerText()), /migliaia in meno del totale ufficiale/);
});

check(
  run,
  "TAS-29",
  "domanda 2: una barra per fascia sulla stessa scala da zero, lunga quanto l'IRPEF ogni 100 euro di reddito, dai redditi più bassi ai più alti, la più alta in primario; le classi MEF nei dettagli",
  async ({ open }) => {
    const page = await open(TAX, { width: 390, height: 844 });
    const card = page.locator("#rapporto");
    const figures = must(taxFigures(irpef), "cifre");
    const groups = pairGroups(figures);
    assert.equal(plain(await card.locator(".playground-answer b").innerText()), taxText("it", "tax-bands-value"));
    assert.equal(plain(await card.locator(".playground-answer span").innerText()), taxText("it", "tax-bands-label"));
    assert.equal(await card.locator(".bar-row, .card-callout, .card-caption").count(), 0, "nessuna fila di barre vecchie, nessun richiamo, nessuna didascalia");
    await card.locator(".scale-bars").scrollIntoViewIfNeeded();
    await settle(page);
    const rows = await scaleBarRows(card);
    assert.equal(rows.length, groups.length);
    assert.deepEqual(
      rows.map(row => plain(row.name)),
      groups.map((_, index) => taxText("it", `tax-band-${String(index + 1)}-name`))
    );
    assert.deepEqual(
      rows.map(row => plain(row.value)),
      groups.map((_, index) => taxText("it", `tax-band-${String(index + 1)}-value`))
    );
    // La scala parte da zero, dice che cosa misura e contiene tutte le fasce; ogni barra è lunga quanto il
    // rapporto della sua fascia, entro mezzo punto.
    const ticks = (await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(text => Number.parseFloat(plain(text).replace(",", ".")));
    const limit = must(ticks.at(-1), "il limite della scala");
    assert.equal(ticks[0], 0, "la scala parte da zero");
    assert.ok(plain(await card.locator(".chart-axis-title").innerText()).length > 0, "la scala dice che cosa misura");
    const ratios = groups.map(group => must(group.ratio, "rapporto della fascia"));
    assert.ok(limit >= Math.max(...ratios), `la scala (${String(limit)}) contiene tutte le fasce`);
    rows.forEach((row, index) => {
      const expected = (must(ratios[index], "rapporto") / limit) * 100;
      assert.ok(
        Math.abs(row.fill - expected) <= 0.5,
        `fascia ${String(index + 1)}: barra al ${String(row.fill)}% della scala, attesa al ${expected.toFixed(1)}%`
      );
    });
    // Una sola fascia in primario: quella con il rapporto più alto. La cifra grande va dalla prima all'ultima.
    const best = ratios.indexOf(Math.max(...ratios));
    assert.deepEqual(
      rows.map(row => row.answer),
      ratios.map((_, index) => index === best)
    );
    assert.equal(taxText("it", "tax-bands-value"), `da ${taxText("it", "tax-band-1-value")} a ${taxText("it", `tax-band-${String(best + 1)}-value`)}`);
    await openAllDetails(page);
    assert.match(plain(await card.locator(".card-details").innerText()), /non sono gli scaglioni di legge/);
    const tableRows = card.locator('[data-irpef-table="bands"] tbody tr');
    assert.equal(await tableRows.count(), figures.bands.length + 1);
    assert.match(plain(await tableRows.first().innerText()), /da «minore di -1\.000» a «da 15\.000 a 20\.000» \(17 classi\)/);
  }
);

check(
  run,
  "TAS-30",
  "domanda 3: le stesse quattro fasce come 100 persone e come 100 euro di IRPEF, due griglie allineate; chi ha dichiarato oltre 50.000 euro a destra in tutte e due",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(TAX, { width, height: 844 });
      const card = page.locator("#quote");
      const figures = must(taxFigures(irpef), "cifre");
      assert.equal(plain(await card.locator(".playground-answer b").innerText()), taxText("it", "tax-shares-value"));
      assert.equal(plain(await card.locator(".playground-answer span").innerText()), taxText("it", "tax-shares-label"));
      assert.equal(plain(await card.locator(".playground-answer small").innerText()), taxText("it", "tax-shares-note"));
      assert.equal(
        await card.locator(".bar-row, .scale-bars, .treemap, .card-callout, .card-caption").count(),
        0,
        "nessuna fila di barre, nessun riquadro a fasce, nessun richiamo, nessuna didascalia"
      );
      await card.locator(".crowd-pair").scrollIntoViewIfNeeded();
      await settle(page);
      assert.deepEqual((await card.locator(".crowd-pair-name").allInnerTexts()).map(plain), ["100 contribuenti", "100 euro di IRPEF"]);
      // Le quattro fasce in tutte e due le griglie, nello stesso ordine e con lo stesso segno: tre fasce
      // basse e il gruppo più alto, l'ultimo, nel colore della risposta.
      const groups = [
        ...figures.bands.slice(0, 3).map(band => ({ people: band.taxpayerShare, tax: band.taxShare })),
        { people: figures.top.taxpayerShare, tax: figures.top.taxShare }
      ];
      const people = await crowdGridShape(card.locator(".crowd-grid").first());
      const euros = await crowdGridShape(card.locator(".crowd-grid.is-money"));
      assertCrowdGrid(
        people,
        groups.map(group => group.people),
        `persone a ${String(width)} px`
      );
      assertCrowdGrid(
        euros,
        groups.map(group => group.tax),
        `euro a ${String(width)} px`
      );
      for (const grid of [people, euros])
        assert.deepEqual(
          grid.map(group => group.kind),
          ["", "is-alt", "", "is-answer"]
        );
      // Le due griglie sono larghe uguali e allineate, così lo stesso gruppo si confronta a colpo d'occhio.
      const boxes = await card.locator(".crowd-grid").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()).map(box => [box.left, box.width]));
      const [first, second] = boxes;
      assert.ok(
        first && second && Math.abs((first[1] ?? 0) - (second[1] ?? 0)) < 1 && Math.abs((first[0] ?? 0) - (second[0] ?? 0)) < 1,
        `griglie allineate: ${JSON.stringify(boxes)}`
      );
      // Le parentesi sotto dicono le due quote del gruppo più alto.
      assert.deepEqual((await card.locator(".crowd-bracket b").allInnerTexts()).map(plain), [
        taxText("it", "tax-top-people-value"),
        taxText("it", "tax-top-tax-value")
      ]);
      // La chiave: le cifre esatte delle quattro fasce, persone e euro.
      assert.deepEqual(
        (await card.locator(".crowd-key.is-pair li:not(.crowd-key-head) b").allInnerTexts()).map(plain),
        [1, 2, 3, 4].flatMap(n => [taxText("it", `tax-pair-${String(n)}-people`), taxText("it", `tax-pair-${String(n)}-tax`)])
      );
      assert.equal(figures.total.netTax - figures.classTaxSum, 3, "scarto MEF di 3.000 euro, non redistribuito");
      await openAllDetails(page);
      assert.equal(plain(await card.locator('[data-lead="tax-shares-totals"]').innerText()), taxText("it", "tax-shares-totals"));
      assert.match(plain(await card.locator('[data-lead="tax-shares-rounding"]').innerText()), /3.000 euro in meno/);
      assert.match(plain(await card.locator(".card-details").innerText()), /riunisce le due fasce più alte, senza dividere nessuna classe MEF/);
      const tableRows = card.locator('[data-irpef-table="shares"] tbody tr');
      assert.equal(await tableRows.count(), figures.bands.length + 1, "la tabella ha le cinque fasce e il totale");
      assert.match(plain(await tableRows.last().innerText()), /Totale MEF/);
      const overflow = await horizontalOverflow(page, { openAllDetails: true });
      assert.equal(overflow.overflows, false, `a ${String(width)} px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
    }
  }
);

// I confini della consegna («Ricerca classe»): vuoto, testo non valido, −2.000 … 1.000.000 euro.
check(run, "TAS-31", "domanda 4: la ricerca dà i limiti della classe MEF, la sua media e quante persone sono, mai l'imposta del lettore", async ({ open }) => {
  const page = await open(TAX, { width: 1280, height: 900 });
  const field = page.locator("#tax-search-amount");
  assert.equal(await field.isDisabled(), false, "a dati arrivati il campo si può usare");
  assert.equal(await page.locator("#fascia .playground-answer").count(), 0, "nessun esempio in grande: la scheda si apre con il campo");
  assert.match(await searchTax(page, ""), /^Vedrai l’IRPEF media di chi ha dichiarato un reddito simile.*non viene inviato né salvato\.$/);
  assert.match(await searchTax(page, "abc"), /^Questo non è un importo/);
  assert.equal(await field.getAttribute("aria-invalid"), "true");
  for (const text of ["−2.000", "-1.000", "0", "1.000", "20.000", "20.001", "29.000", "30.000", "35.000", "35.001", "100.000", "1.000.000"]) {
    const parsed = parseIncomeInput(text, "it-IT");
    if (parsed.kind !== "value") assert.fail(`${text}: non è un importo`);
    const expected = taxPlacementText(translator({}), "it-IT", irpef, parsed.value);
    const shown = await searchTax(page, text);
    // Prima il gruppo di cui è la media, poi la cifra: mai letta come l'imposta di chi scrive.
    assert.ok(shown.startsWith(`${plain(expected.label)} ${plain(expected.title)}`), `${text}: «${shown}»`);
    assert.match(shown, /^Media di chi ha dichiarato /, `${text}: la classe detta con i suoi limiti`);
    // La classe evidenziata fra 100 contribuenti, dentro la sua fascia: una parte sola in primario.
    assert.equal(await page.locator("#tax-search-result .class-place-bar .class-place-in").count(), 1, `${text}: la classe nel disegno`);
    assert.equal(plain(await page.locator("#tax-search-result .crowd-bracket b").innerText()), plain(expected.band));
    assert.ok(
      shown.includes(`${numberFormat("it-IT", { maximumFractionDigits: 0 }).format(placeTaxIncome(irpef, parsed.value).item.taxpayers)} persone`),
      `${text}: quante persone sono nella classe`
    );
    assert.match(shown, /non è il calcolo della tua imposta/);
    assert.doesNotMatch(shown, /paghi|dovrai pagare|la tua IRPEF è/, `${text}: nessuna imposta personale`);
  }
  // I nomi ufficiali delle 34 classi e la regola dei limiti stanno nei dettagli della scheda.
  await openAllDetails(page);
  assert.equal(await page.locator('#fascia [data-irpef-table="classes"] tbody tr').count(), irpef.classes.length);
  assert.match(plain(await page.locator("#fascia .card-details").innerText()), /il limite inferiore è escluso e quello superiore incluso/);
});

check(run, "TAS-32", "i link della pagina di prima portano alle domande nuove", async ({ open }) => {
  const page = await open(`${TAX}#tax-details`, { width: 1280 });
  await settle(page);
  assert.equal(new URL(page.url()).hash, "#classe-dettagli");
  assert.equal(await page.locator("#classe-dettagli").evaluate(node => node instanceof HTMLDetailsElement && node.open), true);
  const change = await open(`${TAX}#tax-change`, { width: 1280 });
  await settle(change);
  assert.equal(new URL(change.url()).hash, "#fascia");
});

check(run, "TAS-21", "la parola «scaglioni» porta al vocabolario, nella lingua della pagina", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(TAX, { lang, width: 1280 });
    const link = page.locator(`#rapporto .card-details a[href="${lang === "it" ? "/vocabolario" : "/en/vocabolario"}#scaglione"]`);
    assert.equal(await link.count(), 1, `${lang}: il collegamento alla voce «Scaglione»`);
  }
});

check(run, "TAS-33", "mai lo scontrino, una stima dell'imposta personale o l'imposta detta incassata", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(TAX, { lang, width: 390, height: 844 });
    assert.equal(await page.locator("#tax-receipt, #tax-form, #tax-contrib, .tax-receipt").count(), 0, `${lang}: lo scontrino non c'è più`);
    const text = plain(await page.locator("main").innerText());
    if (lang === "it") {
      assert.doesNotMatch(text, /\bpaghi\b|stima della tua IRPEF|la tua IRPEF stimata|lo Stato ha incassato/);
    } else {
      assert.doesNotMatch(text, /\byou pay\b|your estimated IRPEF|the State collected/i);
    }
  }
});

// Ritirati con il modello A2 (29 ottobre 2026): lo scontrino che divideva una stima a scaglioni fra le
// missioni dello Stato, il modulo del reddito, i contributi e «Lo sapevi?» (TAS-02…20, TAS-22…24;
// TAS-25 era già ritirato).

// ═══ /redditi (RED) ══════════════════════════════════════════════════════════════════════════
// Sul modello A2 dal 29 ottobre 2026, dal 14 dicembre 2026 su «Il dato parla da sé»: tre domande (cinque
// fasce in proporzione, 100 quadratini per età, ricerca della classe), senza richiami né didascalie.
// Frasi e cifre attese escono da src/site/income-model.ts sullo snapshot, come le scrive build-leads.

const INCOME = "/redditi";
const RED_QUESTION: Readonly<Record<Lang, string>> = {
  it: "Come si distribuiscono i redditi dichiarati?",
  en: "How is reported income distributed?"
};
const RED_STEPS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["Dove si colloca il tuo reddito?", "E quanti dichiarano più di 50.000 euro?", "E come cambia il reddito con l’età?"],
  en: ["Where does your income fall?", "And how many report more than €50,000?", "And how does income change with age?"]
};
const RED_TRANSLATE: Readonly<Record<Lang, Translate>> = { it: translator({}), en: translator(EN) };
const RED_LOCALE: Readonly<Record<Lang, string>> = { it: "it-IT", en: "en-GB" };

function redText(lang: Lang, key: string): string {
  const texts = must(incomeTexts(RED_TRANSLATE[lang], RED_LOCALE[lang], income), "testi di /redditi");
  return plain(must(texts[key], `testo ${key}`));
}

// Il testo di un elemento nell'HTML servito, prima di ogni script.
async function servedText(page: Page, selector: string): Promise<string> {
  return plain(
    await page.evaluate(async (target: string) => {
      const html = await (await fetch(location.pathname, { cache: "no-store" })).text();
      return new DOMParser().parseFromString(html, "text/html").querySelector(target)?.textContent ?? "";
    }, selector)
  );
}

async function searchIncome(page: Page, text: string): Promise<string> {
  const field = page.locator("#income-amount");
  await field.fill(text);
  await field.press("Enter");
  await settle(page);
  return plain(await page.locator("#income-search-result").innerText());
}

for (const lang of LANGS_BOTH) {
  check(run, "RED-01", `l'h1 è la domanda dei redditi, uguale al menu (${lang})`, async ({ open }) => {
    const page = await open(INCOME, { lang });
    const screen = await firstScreen(page);
    assert.equal(screen.h1, RED_QUESTION[lang]);
    assert.equal(screen.menuQuestion, RED_QUESTION[lang]);
    assert.equal(await servedText(page, "main h1"), RED_QUESTION[lang], "nell'HTML servito");
  });

  check(
    run,
    "RED-22",
    `la prima frase dice quanti contribuenti su 100 hanno dichiarato fino a 20.000 euro, con l'anno, già nell'HTML; l'anno delle dichiarazioni è nei dettagli (${lang})`,
    async ({ open }) => {
      const page = await open(INCOME, { lang });
      const expected = redText(lang, "inc-lead");
      assert.ok(expected.includes(String(income.taxYear)) && expected.includes("100"), expected);
      assert.equal(await servedText(page, "#redditi-intro-answer"), expected, "la frase è già nell'HTML servito");
      assert.equal(plain(await page.locator("#redditi-intro-answer").innerText()), expected, "e a dati arrivati resta la stessa");
      const note = page.locator('#apertura-dettagli [data-lead="inc-total-note"]');
      assert.equal(await isShown(note), false, "il totale e l'anno delle dichiarazioni non sono in vista");
      await page.locator("#apertura-dettagli > summary").click();
      assert.equal(plain(await note.innerText()), redText(lang, "inc-total-note"));
      assert.ok(redText(lang, "inc-total-note").includes(String(income.declarationYear)));
    }
  );

  check(run, "RED-23", `quattro domande in ordine, nessuna scheda scura, «Continua» verso /ricchezza (${lang})`, async ({ open }) => {
    const page = await open(INCOME, { lang, width: 1280, height: 900 });
    assert.deepEqual(
      (await page.locator("main .thread-question").allInnerTexts()).map(plain),
      [1, 2, 3, 4].map(n => (lang === "it" ? `Domanda ${String(n)} di 4` : `Question ${String(n)} of 4`))
    );
    assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(plain), RED_STEPS[lang]);
    assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
    assert.equal(await page.locator("p.next-chapter a").getAttribute("href"), lang === "it" ? "/ricchezza" : "/en/ricchezza");
  });
}

check(
  run,
  "RED-24",
  "domanda 1: 100 contribuenti in una griglia sola, in ordine di reddito, la metà segnata; i conteggi non assegnabili e i nomi ufficiali nei dettagli",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(INCOME, { width, height: 844 });
      const card = page.locator("#apertura");
      const figures = must(distributionFigures(income), "fasce");
      // La frase d'apertura ha già la cifra: la scheda la disegna e non la ripete in grande.
      assert.equal(await card.locator(".playground-answer").count(), 0, "nessuna cifra grande che ripete la frase");
      assert.equal(
        await card.locator(".bar-row, .card-callout, .card-caption, .treemap, .crowd-groups").count(),
        0,
        "nessuna fila di barre, richiamo, didascalia o gruppo separato"
      );
      assert.equal(plain(await card.locator(".unit-key").innerText()), "Una figura: un contribuente su 100.");
      await card.locator(".crowd-figure").scrollIntoViewIfNeeded();
      await settle(page);
      // Le cinque fasce da sinistra, dal reddito più basso, e un sesto tratto vuoto per le celle nascoste:
      // ogni fascia ha i suoi conteggi pubblicati su 100 del totale ufficiale, con i resti più grandi.
      const groups = await crowdGridShape(card.locator(".crowd-grid"));
      assertCrowdGrid(
        groups,
        [...figures.rows.map(row => (row.known / income.total) * 100), (figures.unallocated / income.total) * 100],
        `/redditi domanda 1 a ${String(width)} px`
      );
      assert.deepEqual(
        groups.map(group => group.kind),
        ["is-answer", "", "is-alt", "", "is-alt", "is-empty"],
        "la prima fascia è la risposta; il residuo è vuoto"
      );
      assert.equal(await card.locator(".crowd-half, .crowd-half-label").count(), 0, "nessuna linea sopra le figure");
      // La chiave: ogni fascia con la sua cifra esatta e il suo nome.
      assert.deepEqual(
        (await card.locator(".crowd-key li b").allInnerTexts()).map(plain),
        figures.rows.map((_, index) => redText("it", `inc-band-${String(index + 1)}-value`))
      );
      assert.deepEqual(
        (await card.locator(".crowd-key li span").allInnerTexts()).map(plain),
        figures.rows.map((_, index) => redText("it", `inc-band-${String(index + 1)}-name`))
      );
      const overflow = await horizontalOverflow(page, { openAllDetails: false });
      assert.equal(overflow.overflows, false, `a ${String(width)} px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
    }
    // Nei dettagli: chi sono i contribuenti, i conteggi che non si possono assegnare, i nomi ufficiali.
    const page = await open(INCOME, { width: 390, height: 844 });
    const card = page.locator("#apertura");
    const figures = must(distributionFigures(income), "fasce");
    const unallocated = card.locator('[data-lead="inc-unallocated-note"]');
    assert.equal(await isShown(unallocated), false, "i limiti stanno nei dettagli");
    await card.locator("#apertura-dettagli > summary").click();
    const integer = new Intl.NumberFormat("it-IT");
    const known = figures.rows.map(row =>
      income.groups.reduce((sum, group) => sum + row.classes.reduce((subtotal, index) => subtotal + (group.counts[index] ?? 0), 0), 0)
    );
    const note = plain(await unallocated.innerText());
    assert.ok(note.includes(integer.format(income.total - known.reduce((sum, count) => sum + count, 0))));
    assert.match(note, /non una sesta fascia/);
    assert.match(plain(await card.locator("#apertura-dettagli").innerText()), /non tutti i residenti.*quadro LM/s);
    const rows = card.locator('[data-income-table="bands"] tbody tr');
    assert.equal(await rows.count(), figures.rows.length + 1);
    assert.match(plain(await rows.first().innerText()), /da «minore di -1\.000» a «da 15\.000 a 20\.000» \(17 classi\)/);
    for (const [index, row] of figures.rows.entries()) {
      assert.ok(plain(await rows.nth(index).innerText()).includes(integer.format(must(known[index], "conteggio pubblicato"))));
      assert.ok(must(known[index], "conteggio pubblicato") <= row.count[0], "nessuna cella nascosta assegnata a una fascia");
    }
  }
);

check(run, "RED-30", "domanda 3: tre soglie cumulate su una scala da 0 a 4 milioni, quella da 50.000 euro è la risposta", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(INCOME, { lang, width: 390, height: 844 });
    const card = page.locator("#oltre-50mila");
    const counts = must(thresholdCounts(irpef), "conteggi sopra le soglie");
    const texts = must(thresholdTexts(RED_TRANSLATE[lang], RED_LOCALE[lang], irpef), "testi delle soglie");
    for (const [selector, key] of [
      [".playground-answer span", "inc-over-label"],
      [".playground-answer b", "inc-over-value"],
      [".playground-answer small", "inc-over-note"]
    ] as const)
      assert.equal(plain(await card.locator(selector).innerText()), plain(must(texts[key], key)));
    await card.locator(".scale-bars").scrollIntoViewIfNeeded();
    await settle(page);
    const bars = await card.locator(".scale-bar").evaluateAll(nodes =>
      nodes.map(node => {
        const track = node.querySelector(".scale-bar-track")?.getBoundingClientRect();
        const fill = node.querySelector(".scale-bar-fill")?.getBoundingClientRect();
        return { width: track && fill ? (fill.width / track.width) * 100 : NaN, answer: node.classList.contains("is-answer") };
      })
    );
    assert.equal(bars.length, counts.length);
    bars.forEach((bar, index) => {
      const row = must(counts[index], "soglia");
      assert.ok(Math.abs(bar.width - row.count / 40_000) < 0.6, `oltre ${String(row.threshold)}: barra al ${String(bar.width)}%`);
      assert.equal(bar.answer, row.threshold === 50_000);
    });
    assert.deepEqual((await card.locator(".bar-scale > span").allInnerTexts()).map(plain), ["0", "2", "4"]);
    await openAllDetails(page);
    assert.ok((await card.locator('[data-income-table="thresholds"] tbody tr').count()) >= counts.length);
    const overflow = await horizontalOverflow(page, { openAllDetails: false });
    assert.equal(overflow.overflows, false, overflow.offenders.join("; "));
  }
});

check(run, "RED-31", "la ricerca della classe si accende anche se i conteggi sopra le soglie non sono ancora arrivati", async ({ open }) => {
  const page = await open(INCOME, { width: 390, height: 844 });
  let release: () => void = () => undefined;
  const held = new Promise<void>(resolve => {
    release = resolve;
  });
  await page.route("**/data/irpef.json*", async route => {
    await held;
    await route.continue();
  });
  await page.reload({ waitUntil: "commit" });
  await page.locator("#income-amount:enabled").waitFor();
  const rows = page.locator('[data-income-table="thresholds"] tbody tr');
  assert.equal(await rows.count(), 0, "irpef.json è ancora fermo");
  release();
  await rows.first().waitFor({ state: "attached" });
});

check(
  run,
  "RED-25",
  "domanda 4: per ogni età dai 15 anni una barra da 0 a 100, da sinistra chi ha dichiarato fino a 20.000 euro e da destra chi di più; l'età con più contribuenti fino alla soglia è la risposta",
  async ({ open }) => {
    const page = await open(INCOME, { width: 390, height: 844 });
    const card = page.locator("#eta");
    const shares = must(drawnAgeShares(income), "quote per età");
    const rows = must(ageRows(income), "età");
    assert.equal(plain(await card.locator(".playground-answer b").innerText()), redText("it", "inc-age-value"));
    assert.equal(plain(await card.locator(".playground-answer span").innerText()), redText("it", "inc-age-label"));
    // La nota completa la cifra: hanno dichiarato fino a 20.000 euro, come nella domanda 1.
    assert.equal(plain(await card.locator(".playground-answer small").innerText()), redText("it", "inc-age-note"));
    assert.match(redText("it", "inc-age-note"), /^contribuenti hanno dichiarato fino a 20\.000 €, /);
    assert.equal(await card.locator(".bar-row, .card-callout, .card-caption").count(), 0, "nessuna fila di barre, nessun richiamo, nessuna didascalia");
    assert.equal(await card.locator(".unit-grid, .unit-block").count(), 0, "nessun riquadro di quadratini");
    await card.locator(".split-bars").scrollIntoViewIfNeeded();
    await settle(page);
    const bars = await card.locator(".split-bar").evaluateAll(nodes =>
      nodes.map(node => {
        const track = node.querySelector(".split-bar-track")?.getBoundingClientRect();
        const fill = node.querySelector(".split-bar-fill")?.getBoundingClientRect();
        const rest = node.querySelector(".split-bar-rest")?.getBoundingClientRect();
        const share = (box: DOMRect | undefined): number => (track && box && track.width > 0 ? (box.width / track.width) * 100 : NaN);
        return {
          name: node.querySelector(".split-bar-name")?.textContent ?? "",
          value: node.querySelector(".split-bar-value")?.textContent ?? "",
          fill: share(fill),
          rest: share(rest),
          restEnd: track && rest ? Math.abs(rest.right - track.right) : NaN,
          answer: node.classList.contains("is-answer")
        };
      })
    );
    assert.equal(bars.length, shares.length);
    assert.deepEqual(
      bars.map(bar => plain(bar.name)),
      shares.map((_, index) => redText("it", `inc-age-${String(index + 1)}-name`))
    );
    assert.deepEqual(
      bars.map(bar => plain(bar.value)),
      shares.map((_, index) => redText("it", `inc-age-${String(index + 1)}-value`))
    );
    bars.forEach((bar, index) => {
      const row = must(shares[index], "età");
      assert.ok(Math.abs(bar.fill - Math.round(row.belowKnown)) < 0.6, `${bar.name}: fino alla soglia al ${String(bar.fill)}%`);
      assert.ok(Math.abs(bar.rest - Math.round(row.known)) < 0.6, `${bar.name}: oltre la soglia al ${String(bar.rest)}%`);
      assert.ok(bar.restEnd < 1, `${bar.name}: la parte oltre la soglia parte da destra`);
    });
    assert.deepEqual((await card.locator(".bar-scale > span").allInnerTexts()).map(plain), ["0", "50", "100"], "la scala è scritta sotto le barre");
    assert.match(plain(await card.locator(".chart-axis-title").innerText()), /ogni 100 della stessa età$/);
    // Una sola età in primario: quella con più contribuenti fino alla soglia, ed è la cifra grande.
    assert.equal(bars.filter(bar => bar.answer).length, 1);
    const below = shares.map(row => row.belowKnown);
    const best = below.indexOf(Math.max(...below));
    assert.equal(must(bars[best], "età della risposta").answer, true);
    assert.equal(redText("it", "inc-age-value"), redText("it", `inc-age-${String(best + 1)}-value`));
    // Soglie (classi possibili, mai importi interpolati) e medie stanno nei dettagli.
    assert.equal(await isShown(card.locator('[data-lead="inc-age-means"]')), false);
    await openAllDetails(page);
    assert.equal(plain(await card.locator('[data-lead="inc-age-means"]').innerText()), redText("it", "inc-age-means"));
    assert.match(plain(await card.locator(".card-details").innerText()), /classi possibili, con i loro limiti, non importi esatti/);
    assert.equal(await card.locator('[data-income-table="ages"] tbody tr').count(), rows.length);
    const means = (await card.locator('[data-income-table="ages"] tbody tr td:last-child').allInnerTexts()).map(plain);
    for (const [index, row] of rows.entries()) {
      if (row.mean === null) assert.equal(means[index], "n.d.", `${row.key}: nessuna media`);
      else assert.match(must(means[index], "media"), /^[\d.]+ €$/, `${row.key}: la media`);
    }
    assert.equal(await card.locator('[data-income-table="cells"] tbody tr').count(), income.bands.length + 1);
  }
);

// I confini della consegna: vuoto, testo che non è un importo, −2.000 … 1.000.000 euro. Il campo è testo:
// si scrivono come li scrive un lettore italiano.
check(run, "RED-26", "domanda 2: la ricerca dà la classe MEF giusta a ogni confine, vuoto e testo non valido compresi", async ({ open }) => {
  const page = await open(INCOME, { width: 1280, height: 900 });
  const field = page.locator("#income-amount");
  assert.equal(await field.isDisabled(), false, "a dati arrivati il campo si può usare");
  assert.match(
    await searchIncome(page, ""),
    /^Scrivi il tuo reddito di un anno, prima dell’IRPEF: .*cedolare secca\. Resta in questa pagina: non viene inviato né salvato\.$/
  );
  assert.match(await searchIncome(page, "abc"), /^Questo non è un importo/);
  assert.equal(await field.getAttribute("aria-invalid"), "true");
  for (const text of ["−2.000", "-1.000", "0", "1.000", "20.000", "20.001", "29.000", "30.000", "35.000", "35.001", "100.000", "1.000.000"]) {
    const parsed = parseIncomeInput(text, "it-IT");
    if (parsed.kind !== "value") assert.fail(`${text}: non è un importo`);
    const expected = placementText(translator({}), "it-IT", income, parsed.value);
    const shown = await searchIncome(page, text);
    assert.ok(shown.startsWith(plain(expected.title)), `${text}: «${shown}»`);
    assert.equal(await field.getAttribute("aria-invalid"), "false");
    // L'intervallo della classe, con il limite escluso e quello incluso, e la classe fra 100 contribuenti.
    if (expected.limits === null) assert.equal(await page.locator("#income-search-result .class-range").count(), 0, `${text}: nessun intervallo`);
    else assert.deepEqual((await page.locator("#income-search-result .class-range span").allInnerTexts()).map(plain), expected.limits.map(plain));
    assert.equal(
      await page.locator("#income-search-result .class-place-bar .class-place-in").count(),
      expected.position === null ? 0 : 1,
      `${text}: la classe nel disegno`
    );
    assert.doesNotMatch(shown, /%|su 10|meno di te/, `${text}: nessun percentile`);
  }
});

// La revisione dell'anteprima (14 dicembre 2026): le due ricerche, sistemate insieme. Per −1.500, 0,
// 40.000, 43.000 e 400.000 euro: la chiave ha i colori veri dei tre tratti; ogni tratto è largo quanto
// i suoi contribuenti, senza larghezza minima, e una classe al bordo la indica una freccia fuori dalla
// barra, al centro della classe; una parte che c'è e arrotonda a zero è «meno di 0,1»; la fascia più
// ampia e la classe ufficiale hanno due nomi diversi. Un importo oltre i centesimi («40000,001») e le
// cifre scritte con i separatori dell'altra lingua («40.000» in inglese) si fermano con un esempio
// senza separatori, «40000», e tolgono il risultato di prima.
const REVIEW_AMOUNTS = ["−1500", "0", "40000", "43000", "400000"] as const;

async function assertClassPlace(page: Page, result: string, text: string, lang: Lang): Promise<void> {
  const shape = await page.locator(`${result} .class-place`).evaluate(place => {
    const box = (node: Element | null): DOMRect => {
      if (node === null) throw new Error("parte mancante");
      return node.getBoundingClientRect();
    };
    const colour = (selector: string): string => getComputedStyle(place.ownerDocument.querySelector(selector) ?? place).backgroundColor;
    const root = place.closest("[id$='search-result']");
    const scope = root === null ? "" : `#${root.id} `;
    const bar = box(place.querySelector(".class-place-bar"));
    const inside = place.querySelector(".class-place-bar .class-place-in");
    const mark = place.querySelector(".class-place-mark");
    const label = mark?.querySelector("b") ?? null;
    const arrow = label === null ? null : getComputedStyle(label, "::before");
    const end = mark?.classList.contains("is-end") === true;
    const labelBox = box(label);
    return {
      parts: ["below", "in", "above"].map(part => ({
        bar: colour(`${scope}.class-place-bar .class-place-${part}`),
        key: colour(`${scope}.crowd-key.is-place .class-place-${part} > i`),
        width: box(place.querySelector(`.class-place-bar .class-place-${part}`)).width,
        style: ((node: Element | null): string => (node instanceof HTMLElement ? node.style.width : ""))(
          place.querySelector(`.class-place-bar .class-place-${part}`)
        )
      })),
      minWidth: inside === null ? "" : getComputedStyle(inside).minWidth,
      barLeft: bar.left,
      barRight: bar.right,
      barWidth: bar.width,
      classCentre: box(inside).left + box(inside).width / 2,
      arrowCentre: end ? labelBox.right : labelBox.left,
      arrowHeight: arrow === null ? 0 : Number.parseFloat(arrow.borderBottomWidth),
      markBelow: labelBox.top >= bar.bottom - 0.5,
      band: place.querySelector(".crowd-bracket b")?.textContent ?? "",
      official: label?.textContent ?? ""
    };
  });
  for (const [index, part] of shape.parts.entries()) {
    assert.equal(part.key, part.bar, `${text}: il segno ${String(index + 1)} della chiave ha il colore del suo tratto`);
    const share = Number.parseFloat(part.style);
    assert.ok(Math.abs(part.width - (share / 100) * shape.barWidth) < 0.75, `${text}: il tratto ${String(index + 1)} è largo quanto i suoi contribuenti`);
  }
  assert.ok(shape.minWidth === "0px" || shape.minWidth === "auto", `${text}: nessuna larghezza minima sulla classe (${shape.minWidth})`);
  assert.ok(shape.arrowHeight > 0, `${text}: la freccia c'è`);
  assert.ok(shape.markBelow, `${text}: la freccia sta sotto la barra, fuori dai dati`);
  assert.ok(
    Math.abs(shape.arrowCentre - shape.classCentre) < 1.5,
    `${text}: la freccia è al centro della classe (${String(shape.arrowCentre)} contro ${String(shape.classCentre)})`
  );
  assert.ok(shape.arrowCentre >= shape.barLeft - 0.5 && shape.arrowCentre <= shape.barRight + 0.5, `${text}: la freccia resta sulla barra`);
  const [bandStart, officialStart] = lang === "it" ? ["Fascia più ampia: ", "Classe ufficiale «"] : ["Wider band: ", "Official class “"];
  assert.ok(normalizeText(shape.band).startsWith(bandStart), `${text}: «${shape.band}»`);
  assert.ok(normalizeText(shape.official).startsWith(officialStart), `${text}: «${shape.official}»`);
  // Le cifre della chiave: una parte con contribuenti non si scrive mai zero.
  const figures = (await page.locator(`${result} .crowd-key.is-place li b`).allInnerTexts()).map(plain);
  for (const [index, figure] of figures.entries()) {
    if (Number.parseFloat(must(shape.parts[index], "parte").style) > 0) assert.notEqual(figure.replace(",", "."), "0.0", `${text}: parte ${String(index + 1)}`);
  }
}

for (const [code, path, input, result] of [
  ["RED-29", INCOME, "#income-amount", "#income-search-result"],
  ["TAS-34", TAX, "#tax-search-amount", "#tax-search-result"]
] as const) {
  for (const lang of LANGS_BOTH) {
    check(
      run,
      code,
      `la ricerca: chiave con i colori veri, freccia fuori dalla barra, «meno di 0,1», fascia e classe con due nomi, importi ambigui fermati (${lang})`,
      async ({ open }) => {
        for (const [width, theme] of [
          [390, "light"],
          [320, "dark"]
        ] as const) {
          const page = await open(path, { width, height: 900, lang, theme });
          const field = page.locator(input);
          for (const amount of REVIEW_AMOUNTS) {
            await field.fill(lang === "it" ? amount : amount.replace("−", "-"));
            await field.press("Enter");
            await settle(page);
            await assertClassPlace(page, result, `${amount} € a ${String(width)} px`, lang);
            assert.equal(await field.getAttribute("aria-invalid"), "false");
          }
          // L'importo più piccolo: la classe ha contribuenti ma arrotonda a zero su 100.
          await field.fill("-1500");
          await field.press("Enter");
          await settle(page);
          assert.equal(plain(await page.locator(`${result} .crowd-key.is-place li.is-answer b`).innerText()), lang === "it" ? "meno di 0,1" : "under 0.1");
          const overflow = await horizontalOverflow(page);
          assert.equal(overflow.overflows, false, `a ${String(width)} px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
          // Gli importi ambigui: il risultato di prima se ne va e l'esempio non ha separatori.
          for (const [typed, message] of lang === "it"
            ? ([
                ["40000,001", /^Si arriva al massimo ai centesimi.*per esempio 40000\.$/],
                ["40,000", /^Si arriva al massimo ai centesimi/]
              ] as const)
            : ([
                ["40.000", /^Amounts go down to cents at most.*for example 40000\.$/],
                ["40000.001", /^Amounts go down to cents at most/]
              ] as const)) {
            await field.fill(typed);
            await field.press("Enter");
            await settle(page);
            assert.match(plain(await page.locator(result).innerText()), message, typed);
            assert.equal(await field.getAttribute("aria-invalid"), "true", typed);
            assert.equal(await page.locator(`${result} .class-place`).count(), 0, `${typed}: nessun disegno`);
          }
          await field.fill("abc");
          await field.press("Enter");
          await settle(page);
          assert.match(plain(await page.locator(result).innerText()), lang === "it" ? /per esempio 40000 oppure −1500\.$/ : /for example 40000 or −1500\.$/);
        }
      }
    );
  }
}

check(run, "RED-27", "i link della pagina di prima portano alle domande nuove", async ({ open }) => {
  const page = await open(`${INCOME}#fonti-redditi`, { width: 1280 });
  await settle(page);
  assert.equal(new URL(page.url()).hash, "#apertura-dettagli");
  assert.equal(await page.locator("#apertura-dettagli").evaluate(node => node instanceof HTMLDetailsElement && node.open), true);
  const personal = await open(`${INCOME}#personal-title`, { width: 1280 });
  await settle(personal);
  assert.equal(new URL(personal.url()).hash, "#posizione");
});

check(
  run,
  "RED-21",
  "i nomi ufficiali delle classi MEF restano visibili: nella tabella delle fasce, in quella delle 34 classi e nel risultato",
  async ({ open }) => {
    const page = await open(INCOME, { width: 1280 });
    await openAllDetails(page);
    const labels = (await page.locator('[data-income-table="classes"] tbody th').allInnerTexts()).map(plain);
    assert.deepEqual(
      labels,
      income.bands.map(band => band.label)
    );
    const shown = await searchIncome(page, "30.000");
    assert.ok(shown.includes(`«${must(income.bands[locateIncome(income.bands, 30_000)], "classe").label}»`), shown);
  }
);

check(run, "RED-28", "mai la vecchia tabella a calore, il confronto «dichiarano meno di te» o un percentile dentro la classe", async ({ open }) => {
  const page = await open(INCOME, { width: 390, height: 844 });
  assert.equal(await page.locator("#income-distribution, #income-age, .income-result-card, .income-rank").count(), 0);
  // Il limite è dichiarato nei dettagli della ricerca; in vista non c'è nessun confronto con il lettore.
  assert.doesNotMatch(plain(await page.locator("main").innerText()), /meno di te|percentil/);
  await openAllDetails(page);
  const text = plain(await page.locator("main").innerText());
  assert.match(text, /non in che punto della classe ti trovi né quanti dichiarano meno di te/);
  // Il limite dichiarato non è un percentile attribuito al lettore.
  assert.doesNotMatch(text.replace("né quanti dichiarano meno di te", ""), /dichiara(no)? meno di te|su 10 dei contribuenti/);
});

// «69,7–81,3%» → [69.7, 81.3]; «1,1%» → [1.1]. Lo usano gli esempi del vocabolario.
function percentsIn(text: string): number[] {
  return [...text.matchAll(/\d+(?:,\d+)?/g)].map(match => italianNumber(match[0]));
}

// ═══ /catalogo (CAT) ═════════════════════════════════════════════════════════════════════════

const CATALOG = "/catalogo#catalogo";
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

check(run, "CAT-01", "l'h1 è «Da dove vengono i numeri?»; la pagina non sta nei gruppi del menu e ci si arriva dal piè di pagina", async ({ open }) => {
  const page = await open(CATALOG, { width: 1280, height: 900 });
  assert.equal((await firstScreen(page)).h1, "Da dove vengono i numeri?");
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

check(run, "CAT-02", "la risposta collega le fonti alle pagine e i dettagli ai dataset; nessun conteggio di file come prova di qualità", async ({ open }) => {
  const page = await open("/catalogo");
  assert.equal(await textOf(page, ".home-lead"), sourcesLead(translator({}), sourceRows(translator({}), sourceSnapshots())));
  assert.equal(await page.locator("#dataset-count, #family-count, #theme-count, #catalog-answer").count(), 0);
  // Pagina per pagina è fuori dal dettaglio (revisione grafica del 14 dicembre 2026): una riga chiusa per
  // pagina, e sopra la tabella pagine × fonti, con una riga per pagina che porta alla sua.
  assert.equal(await page.locator("#mappa > details.sources-page").count(), SOURCE_PAGES.length);
  assert.equal(await page.locator(".source-matrix tbody tr").count(), SOURCE_PAGES.length);
  // Chi pubblica i dati viene prima, una riga per fonte (con i due riferimenti); l'elenco delle pagine sta
  // nella terza domanda, con la via per segnalare un errore (lettura alla cieca del 22 dicembre 2026).
  assert.equal(await page.locator("#fonti .sources-case tbody tr").count(), SOURCE_FAMILIES.length);
  assert.equal(await page.locator("#controllo #mappa").count(), 1);
  assert.ok(await page.locator('#controllo a[href="/note-legali#errori"]').isVisible());
  assert.equal(await page.locator("#catalogo").evaluate(element => element instanceof HTMLDetailsElement && element.open), false);
  const fetched = await page.evaluate(() => performance.getEntriesByType("resource").map(entry => new URL(entry.name).pathname));
  assert.ok(!fetched.includes("/data/catalog-families.json"), "il catalogo BDAP resta da caricare finché il dettaglio è chiuso");
  assert.ok(!fetched.includes("/data/catalog.json"), "le pubblicazioni non sono richieste per la mappa");
  await page.locator('.source-matrix a[href="#fonte-debt"]').click();
  await settle(page);
  assert.equal(
    await page.locator("#fonte-debt").evaluate(element => element instanceof HTMLDetailsElement && element.open),
    true,
    "la riga della tabella apre la sua pagina"
  );
  assert.ok(await page.locator('#fonte-debt a[href="/data/debt.json"]').first().isVisible());
  await toggleSummary(page.locator("#fonte-wealth"));
  assert.ok(await page.locator('#fonte-wealth a[href="/data/wealth.json"]').first().isVisible());
});

check(run, "CAT-03", "a 390×844 titolo e risposta sono nella prima schermata; ricerca e filtri restano nel dettaglio chiuso", async ({ open }) => {
  const page = await open("/catalogo", { width: 390, height: 844 });
  await scrollToTop(page);
  const heading = await boxOf(page.locator("h1"));
  const answer = await boxOf(page.locator(".home-lead"));
  assert.ok(answer.top >= heading.bottom - 1, "la risposta segue il titolo");
  assert.ok(answer.bottom <= 844, "la risposta sta nella prima schermata");
  assert.equal(await page.locator("#catalogo").evaluate(element => element instanceof HTMLDetailsElement && element.open), false);
  for (const selector of ["#search", "#theme-strip", "#content-filter", "#theme-filter", "#cadence-filter"])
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
check(run, "CAT-06", "«/» porta il fuoco nella ricerca, e dentro un campo resta un carattere", async ({ open }) => {
  const page = await open(CATALOG, { width: 1280, height: 900 });
  assert.equal(normalizeText(await page.locator(".search-field kbd").innerText()), "/", "il suggerimento dice il tasto vero");
  for (const combo of ["Control+k", "Meta+k"]) {
    await page.locator("h1").click();
    await page.keyboard.press(combo);
    const focused = await page.evaluate(() => document.activeElement?.id ?? "");
    assert.notEqual(focused, "search", `${combo} resta al browser`);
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

  // Una richiesta tardiva fallita non deve cancellare le famiglie già disponibili.
  let release: ((route: Route) => void) | null = null;
  const requested = new Promise<Route>(resolve => {
    release = resolve;
  });
  const delayed = await open(CATALOG, {
    prepare: async page => {
      await page.route("**/data/catalog.json", route => {
        must(release, "richiesta delle pubblicazioni")(route);
      });
    }
  });
  await delayed.locator('[data-mode="datasets"]').click();
  const route = await requested;
  await delayed.locator('[data-mode="families"]').click();
  const failed = delayed.waitForEvent("requestfailed", request => request.url().endsWith("/data/catalog.json"));
  await route.abort();
  await failed;
  await settle(delayed);
  assert.equal(await resultTotal(delayed), catalog.stats.totalFamilies);
  assert.ok((await shownCards(delayed)) > 0, "l’errore delle pubblicazioni non cancella le famiglie");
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

check(run, "CAT-11", "la scheda di famiglia apre una finestra col dettaglio; una pubblicazione apre la sua scheda; × o Esc la chiudono", async ({ open }) => {
  const page = await open(CATALOG, { width: 1280, height: 900 });
  const dialog = page.locator("#dataset-dialog");
  const isOpen = (): Promise<boolean> => dialog.evaluate(element => element instanceof HTMLDialogElement && element.open);
  const launcher = page.locator("[data-family-id]").first();
  await launcher.click();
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
  assert.equal(await isOpen(), false, "Esc chiude la finestra");
  assert.ok(await launcher.evaluate(element => element === document.activeElement), "Esc riporta il fuoco alla scheda");
  await launcher.click();
  await dialog.locator(".dialog-close").click();
  assert.equal(await isOpen(), false, "la × chiude la finestra");
  assert.ok(await launcher.evaluate(element => element === document.activeElement), "la × riporta il fuoco alla scheda");
  await page.locator('[data-mode="datasets"]').click();
  await page.locator("[data-dataset-id]").first().click();
  assert.equal(await isOpen(), true, "«Apri la scheda ↗» apre la finestra");
});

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
  const details = page.locator("#atlante");
  await page.locator("#atlas-grid .atlas-card").first().waitFor();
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
  assert.match(await textOf(page, "#copertura h2"), /Che cosa misurano, e che cosa resta fuori\?/);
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
  const page = await open("/catalogo", { width: 390, height: 844 });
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
  collection: "/data/execution.json"
};
const VOCABULARY_GROUPS: readonly string[] = ["Il bilancio dello Stato", "Debito, prezzi e lavoro", "Le tasse", "Le famiglie"];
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
  "l'h1 è «Che cosa vogliono dire le parole dei conti pubblici?» e non è nel menu; /le-mie-tasse ha le sue parole collegate",
  async ({ open }) => {
    for (const lang of LANGS_BOTH) {
      const page = await open(VOCABULARY, { lang, width: 1280, height: 900 });
      const expected = lang === "it" ? "Che cosa vogliono dire le parole dei conti pubblici?" : "What do the words of the public accounts mean?";
      assert.equal((await firstScreen(page)).h1, expected);
      const groupLinks = await page.locator("#primary-nav .nav-group-links a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
      assert.ok(!groupLinks.some(href => href.includes("vocabolario")), "il vocabolario non è nei gruppi del menu");
      const tax = await open("/le-mie-tasse", { lang });
      const hrefs = await tax.locator('a[href*="vocabolario#"]').evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
      assert.ok(hrefs.length >= 2, "le parole collegate di /le-mie-tasse");
    }
  }
);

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

// Il modello A2 (consegna «Vocabolario»): la risposta d'apertura è una parola, «accertato»; i conteggi
// del registro stanno nella frase subito sotto.
check(run, "VOC-02", "la risposta d'apertura spiega «accertato»; la frase sotto dice quante parole e quanti esempi (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(VOCABULARY, { lang });
    const words = await page.locator(".vocabulary-entry").count();
    const examples = await page.locator("[data-example]").count();
    assert.equal(words, 24);
    assert.equal(examples, 4);
    const lead = plain(await textOf(page, "[data-vocabulary-lead]"));
    assert.match(
      lead,
      lang === "it"
        ? /^Per esempio, «accertato» vuol dire che lo Stato ha il diritto di incassare/
        : /^For example, “accertato” \(assessed\) means the State has the right to collect/,
      `${lang}: ${lead}`
    );
    const count = await textOf(page, "[data-vocabulary-count]");
    assert.deepEqual(numbersIn(count), [words, examples], `${lang}: ${count}`);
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

// L'indice sta nell'apertura, dentro «Indice delle 24 parole», chiuso all'arrivo (modello A2).
async function openIndex(page: Page): Promise<void> {
  const index = page.locator(".home-hero details.page-detail");
  if ((await index.getAttribute("open")) === null) await index.locator("> summary").click();
  await page.locator(".vocabulary-index a").first().waitFor();
}

check(
  run,
  "VOC-04",
  "«Indice delle 24 parole» nell'apertura, chiuso: aperto, pillole alte 44 px, per gruppo, che sul telefono vanno a capo",
  async ({ open }) => {
    const page = await open(VOCABULARY, { width: 390 });
    assert.equal(await page.locator(".home-hero details.page-detail").getAttribute("open"), null, "l'indice è chiuso all'arrivo");
    assert.equal(plain(await textOf(page, ".home-hero details.page-detail > summary")), "Indice delle 24 parole");
    await openIndex(page);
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
    assert.equal(pills.length, 24);
    for (const pill of pills) {
      assert.ok(pill.height >= 44 && pill.width >= 44, `«${pill.text}» misura ${Math.round(pill.width)}×${Math.round(pill.height)} px`);
    }
    assert.ok(new Set(pills.map(pill => pill.top)).size >= 8, "le pillole vanno a capo su più righe");
    const groups = await page.locator(".vocabulary-index-group > p").allInnerTexts();
    assert.deepEqual(groups.map(plain), VOCABULARY_GROUPS);
    const wide = await open(VOCABULARY, { width: 1280, height: 900 });
    const overflow = await horizontalOverflow(wide);
    assert.equal(overflow.overflows, false);
  }
);

check(run, "VOC-05", "le parole nell'ordine in cui le incontra un lettore: bilancio, debito, tasse, famiglie", async ({ open }) => {
  const page = await open(VOCABULARY);
  const headings = await page.locator(".vocabulary-group h2").allInnerTexts();
  assert.deepEqual(headings.map(plain), VOCABULARY_GROUPS);
  const order = await page
    .locator(".vocabulary-group")
    .evaluateAll(groups => groups.map(group => [...group.querySelectorAll(".vocabulary-entry")].map(entry => entry.id)));
  assert.deepEqual(
    order.map(group => group.length),
    [8, 7, 5, 4]
  );
  assert.equal(order.flat().length, 24);
  assert.deepEqual(order[0]?.slice(0, 2), ["previsione-definitiva", "saldo-netto-da-finanziare"]);
  assert.equal(order[1]?.[0], "debito-pubblico");
  assert.equal(order[2]?.[0], "irpef");
  assert.equal(order[3]?.at(-1), "ricchezza-netta");
});

check(
  run,
  "VOC-06",
  "ogni voce: al massimo due frasi, «Sul sito:» con le pagine, «Fonte:» con la sua fonte; in inglese, accanto alla parola, il nome italiano delle fonti",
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
          links: node.querySelectorAll(".vocabulary-where a").length,
          source: node.querySelector(".vocabulary-source")?.textContent ?? "",
          sources: node.querySelectorAll(".vocabulary-source a").length
        }))
      );
      assert.equal(entries.length, 24);
      for (const entry of entries) {
        assert.ok(entry.links >= 1, `${lang} «${entry.term}»: nessuna pagina in «Sul sito»`);
        assert.match(plain(entry.where), lang === "it" ? /^Sul sito:/ : /^On this site:/);
        assert.equal(entry.sources, 1, `${lang} «${entry.term}»: la fonte sotto la voce`);
        assert.match(plain(entry.source), lang === "it" ? /^Fonte:/ : /^Source:/);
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
    await openIndex(page);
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

check(run, "VOC-11", "IRPEF: il cursore del reddito divide fra gli scaglioni, stima del portale; a 30.000 € l'IRPEF è 7.100 €", async ({ open }) => {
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
});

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
  const rows = [...execution.revenueCollection].sort((a, b) => a.year - b.year);
  const bounds = await rangeBounds(page, "collection");
  assert.equal(bounds.value, execution.budgetExecution.at(-1)?.year, "il cursore parte dall'anno che /previsto-e-speso mostra");
  for (const year of [bounds.min, bounds.value, bounds.max]) {
    const row = must(
      rows.find(item => item.year === year),
      `riga del ${year}`
    );
    const totals = revenueCollectionTotals(row);
    await setExampleRange(page, "collection", year);
    const text = await exampleText(page, "collection");
    if (totals.assessed <= 0) {
      assert.match(text, /Il rendiconto non riporta entrate accertate/);
      assert.doesNotMatch(text, /n\.d\./);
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
  const executionPage = await open("/previsto-e-speso");
  // Accertato e versato stanno nei dettagli della quarta domanda (modello A2): si aprono prima di leggere.
  await openAllDetails(executionPage);
  const executionText = plain(await executionPage.locator("main").innerText());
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

check(run, "VOC-16", "i collegamenti «Sul sito:» e «Fonte:» delle voci: nessun 404, nella lingua della pagina; fonti su domini ufficiali", async ({ open }) => {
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
    const external = await page.locator(".vocabulary-source a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
    assert.equal(external.length, 24, `${lang}: ${external.length} fonti, una per voce`);
    for (const href of external) {
      const host = new URL(href).hostname;
      assert.ok(
        OFFICIAL_HOSTS.some(allowed => host === allowed || host.endsWith(`.${allowed}`)),
        `${lang}: ${href} non è su un dominio ufficiale`
      );
      assert.equal(new URL(href).protocol, "https:");
    }
  }
});

// Sul modello A2 solo la home rivaluta importi: il collegamento si verifica dove si usa.
check(run, "VOC-17", "la home collega al vocabolario la rivalutazione che applica agli importi", async ({ open }) => {
  let missing = 0;
  for (const path of ["/"]) {
    const page = await open(path);
    const hrefs = await page.locator('main a[href*="vocabolario#"]').evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
    if (!hrefs.includes("/vocabolario#rivalutato-a-oggi")) missing += 1;
  }
  assert.equal(missing, 0, `${missing} pagine su 1 senza il collegamento a #rivalutato-a-oggi`);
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

check(
  run,
  "VOC-19",
  "il rendiconto (execution.json) non si scarica prima che il lettore apra l'esempio del versato; analyses.json (7 MB) mai",
  async ({ open }) => {
    for (const anchor of ["", "#versato"]) {
      const requests: string[] = [];
      const page = await open(`${VOCABULARY}${anchor}`, { prepare: recordRequests(requests) });
      await openExample(page, "irpef");
      await openExample(page, "inflation");
      await openExample(page, "median");
      await page.waitForTimeout(300);
      assert.ok(!requests.includes("/data/execution.json"), `execution.json richiesto prima dell'esempio del versato (${anchor || "senza ancora"})`);
      await openExample(page, "collection");
      assert.ok(requests.includes("/data/execution.json"), "con l'esempio del versato aperto, execution.json arriva");
      assert.ok(!requests.includes("/data/analyses.json"), "analyses.json non serve più all'esempio del versato");
    }
  }
);

check(run, "VOC-20", "nessuna definizione di più di due frasi (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(VOCABULARY, { lang });
    const definitions = await page.locator(".vocabulary-definition").allInnerTexts();
    assert.equal(definitions.length, 24);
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

// «Il dato parla da sé» e la lettura alla cieca del 22 dicembre 2026: una parola d'esempio con la sua barra
// nell'apertura, poi una scheda sola che riprende la cifra non riscossa, poi tutte le voci.
check(run, "VOC-23", "accanto all'apertura una scheda sola sugli euro non riscossi, fra accertato e riscosso; poi le voci", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(VOCABULARY, { lang });
    assert.equal(await page.locator("main .analysis-card").count(), 1, `${lang}: una scheda sola`);
    assert.equal(await page.locator("main .thread-question").count(), 0, `${lang}: una domanda sola non si numera`);
    // La domanda riprende la cifra scritta sotto la barra dell'apertura.
    const rest = must(/\d+[.,]\d/.exec(await textOf(page, '#esempio [data-lead="voc-collected-rest"]')), "cifra non riscossa")[0];
    assert.ok(plain(await textOf(page, "#passi-title")).includes(rest), `${lang}: la domanda riprende ${rest}`);
    assert.ok(plain(await textOf(page, "#passi .word-steps-mark")).includes(rest), `${lang}: il segno riprende ${rest}`);
    assert.equal(await page.locator("#passi .word-steps > li").count(), 3);
    assert.equal(plain(await textOf(page, "#passi .word-steps > li.is-current b")), lang === "it" ? "Accertato" : "Assessed");
    // Gli accessi diretti restano: le ancore delle voci esistono e l'indice o la scheda ci portano.
    for (const id of ["riscosso", "versato", "impegno", "pagato"]) assert.ok((await page.locator(`main a[href="#${id}"]`).count()) >= 1, `${lang}: #${id}`);
    // Niente richiami né didascalie sotto i disegni: quello che serve sta nel disegno o nei dettagli.
    assert.equal(await page.locator("main .home-hero :is(.card-callout, .card-caption)").count(), 0, `${lang}: richiami o didascalie`);
    // La fonte della definizione e la pagina che usa la parola: nei dettagli e nella voce.
    assert.equal(await page.locator('#passi-dettagli a[href*="glossario=accertamento"]').count(), 1);
    assert.equal(await page.locator(`#passi-dettagli a[href="${lang === "it" ? "" : "/en"}/previsto-e-speso#entrate"]`).count(), 1);
  }
});

check(
  run,
  "VOC-24",
  "l'apertura è un esempio vero: una barra di 100 euro accertati, piena la parte riscossa e tratteggiata quella che manca, con le somme di /previsto-e-speso; nessun importo inventato",
  async ({ open }) => {
    // Le stesse entrate finali e lo stesso anno della quarta domanda di /previsto-e-speso.
    const year = must(execution.budgetExecution.at(-1), "ultimo anno delle spese").year;
    const totals = revenueCollectionTotals(
      must(
        execution.revenueCollection.find(row => row.year === year),
        `entrate del ${String(year)}`
      )
    );
    assert.ok(totals.assessed > 0);
    const share = (totals.collected / totals.assessed) * 100;
    const page = await open(VOCABULARY, { width: 390, height: 844 });
    // Il disegno sta nell'apertura, sotto la frase: la barra comincia nella prima schermata del telefono.
    const card = page.locator("#esempio");
    assert.ok((await boxOf(card.locator(".scale-bar-track"))).top < 500, "la barra nella prima schermata");
    assert.equal(plain(await card.locator('[data-lead="voc-collected-label"]').innerText()), `${String(year)}: riscossi, ogni 100 euro accertati`);
    assert.equal(plain(await card.locator('[data-lead="voc-collected-value"]').innerText()), `${oneDecimal.format(share)} €`);
    // Una barra di 100: piena la quota con un decimale, come la cifra stampata, tratteggiato quello che manca.
    const rows = await scaleBarRows(card);
    assert.equal(rows.length, 1, "una sola barra");
    const bar = must(rows[0], "barra");
    const fill = Math.min(100, Math.round(share * 10) / 10);
    const rest = Math.round((100 - fill) * 10) / 10;
    assert.ok(Math.abs(bar.fill - fill) <= 0.5, `parte piena al ${String(bar.fill)}%, attesa al ${String(fill)}%`);
    assert.ok(Math.abs(bar.rest - rest) <= 0.5, `tratteggio al ${String(bar.rest)}%, atteso al ${String(rest)}%`);
    assert.equal(plain(bar.note), rest > 0 ? `${oneDecimal.format(rest)} € non riscossi` : "");
    assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(plain), ["0", "50", "100 €"]);
    assert.match(plain(await card.locator(".unit-key").innerText()), /^Riscosso vuol dire incassato davvero\.$/);
    // Quello che manca non è chiamato evasione: la scheda lo dice, e i suoi dettagli fanno il conto.
    const steps = page.locator("#passi");
    assert.match(plain(await steps.locator(".playground-answer small").innerText()), /non è per forza evasione/);
    await steps.locator("details.card-details > summary").click();
    const details = plain(await steps.locator("details.card-details").innerText());
    assert.match(details, /calcolo del portale/);
    assert.ok(details.includes(`${oneDecimal.format(totals.paidToTreasury / 1e9)} mld € già versati in Tesoreria`), details);
    assert.equal(await steps.locator("details.card-details .vocabulary-case tbody tr").count(), 3, "accertato, riscosso e versato nei dettagli");
    // Fuori dai disegni, dalla domanda che ne riprende la cifra e dai dettagli, nessun importo.
    assert.ok(
      details.includes(`${oneDecimal.format(totals.assessed / 1e9)} mld € accertati, ${oneDecimal.format(totals.collected / 1e9)} mld € riscossi`),
      details
    );
    const others = plain(
      await page
        .locator("main .home-lead, main #passi .playground-answer")
        .allInnerTexts()
        .then(parts => parts.join(" "))
    );
    assert.ok(!/\d[\d.,]*\s?(€|mld|miliardi)/.test(others), `un importo fuori dall'esempio: ${others}`);
  }
);

// ═══ /viaggio-di-un-euro (VIA) ═══════════════════════════════════════════════════════════════

const JOURNEY = "/viaggio-di-un-euro";
const journeyYear = euroJourney.coverage.latestYear;

// «Il dato parla da sé» (14 dicembre 2026): la risposta nell'apertura, poi cinque domande. La prima sta
// nella scheda accanto alla frase (#viaggio), le altre quattro nel filo (#uscite, #servizi, #paesi,
// #stipendi); le tasse dentro i prezzi (#prezzi) stanno nei dettagli della seconda. Tutto
// il disegno è HTML scritto da build-leads; il modulo della pagina scrive solo tabelle, litro e aliquote.
const JOURNEY_STEPS = ["viaggio", "uscite", "servizi", "paesi", "stipendi"] as const;
type JourneyStepId = (typeof JOURNEY_STEPS)[number];

function journeyCard(page: Page, id: JourneyStepId): Locator {
  return id === "viaggio" ? page.locator("#viaggio") : page.locator(`#${id} > article`);
}

// I numeri attesi, dai calcoli puri del sito sullo snapshot (euro-journey-model.ts): le uscite arrotondate
// dello stipendio medio con la spesa media e il carrello che resta, la busta paga dei tre stipendi e le tasse dentro i
// prezzi dei cinque panieri.
const averageJourney = must(journey(euroJourney, PAGE_CASE, "average", journeyYear), "viaggio dello stipendio medio");
const expectedWaterfall = roundedJourney(averageJourney);
// Le pile nell'ordine del viaggio: i contributi (azienda, dipendente), poi le imposte (sul reddito, nei prezzi).
const expectedOutflows = OUTFLOW_IDS.map(id => expectedWaterfall.outflows[id]);
// Le quattro tappe del viaggio: 100, il lordo, il netto e il carrello, sulle uscite stampate.
const expectedStages: readonly number[] = [
  100,
  100 - expectedWaterfall.outflows.employer,
  100 - expectedWaterfall.outflows.employer - expectedWaterfall.outflows.employee - expectedWaterfall.outflows.incomeTax,
  expectedWaterfall.residual
];
const expectedEarnings = earningsFor(findCase(euroJourney, PAGE_CASE), journeyYear);
interface ExpectedCase {
  readonly gross: number;
  readonly net: number;
}
const expectedCases: readonly ExpectedCase[] = TABLE_CASE_IDS.map(id => {
  const earnings = earningsFor(findCase(euroJourney, id), journeyYear);
  return { gross: earnings.gross, net: Math.round((earnings.net / earnings.labourCost) * 100) };
});
const priceShare = (basket: (typeof BASKET_IDS)[number]): number => must(basketTaxShare(euroJourney, basket, journeyYear), basket) * 100;
// La media di tutti gli acquisti per prima, poi dal prezzo con più tasse dentro.
const expectedPrices: readonly number[] = [
  priceShare("average"),
  ...BASKET_IDS.filter(basket => basket !== "average")
    .map(priceShare)
    .sort((left, right) => right - left)
];

interface AnswerParts {
  readonly label: string;
  readonly value: string;
  readonly note: string;
}

// Le tre parti della risposta di una domanda: che cosa misura (span), la cifra (b), la nota (small).
async function answerOf(page: Page, id: JourneyStepId): Promise<AnswerParts> {
  const parts = await journeyCard(page, id)
    .locator(".playground-answer > div")
    .first()
    .evaluate(element => ({
      label: element.querySelector(":scope > span")?.textContent ?? "",
      value: element.querySelector(":scope > b")?.textContent ?? "",
      note: element.querySelector(":scope > small")?.textContent ?? ""
    }));
  return { label: plain(parts.label), value: plain(parts.value), note: plain(parts.note) };
}

async function allText(page: Page): Promise<string> {
  await openAllDetails(page);
  return normalizeText(await page.locator("main").innerText());
}

for (const lang of LANGS_BOTH) {
  check(run, "VIA-01", `l'h1 è la domanda; nel menu la pagina sta nel gruppo «Dove ti collochi?» accanto a Le mie tasse (${lang})`, async ({ open }) => {
    const page = await open(JOURNEY, { lang, width: 1280, height: 900 });
    const expected = lang === "it" ? "Quanto resta nel carrello da 100 euro di costo del lavoro?" : "How much of €100 in labour cost ends up in the basket?";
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
  "la prima frase: quanti euro restano nel carrello su 100 spesi dall'azienda per lo stipendio medio, con il caso calcolato detto sotto",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280 });
    const sentence = await textOf(page, "#viaggio-intro-answer");
    const found = must(
      /^Nel (\d{4}), di 100 euro spesi da un’azienda per un dipendente con lo stipendio medio, (\d+) arrivano in busta paga e circa (\d+) restano nel carrello in beni e servizi\.$/.exec(
        sentence
      ),
      `frase: ${sentence}`
    );
    assert.equal(Number(found[1]), journeyYear, "l'ultimo anno pubblicato");
    assert.equal(Number(found[2]), expectedStages[2], "il netto in busta paga, dal modello");
    assert.equal(Number(found[3]), expectedWaterfall.residual, "il carrello che resta, dal modello");
    assert.ok(await page.locator(".home-lead > b#viaggio-intro-answer").isVisible(), "la risposta, in grassetto, apre la pagina");
    const source = await textOf(page, ".home-source");
    assert.match(source, /esempio calcolato dal portale su dati Eurostat/);
    assert.match(source, /non una busta paga vera/);
    // Che cos'è il costo del lavoro e che il carrello non è denaro ricevuto: sotto il nome della tappa.
    const notes = (await page.locator("#viaggio .journey-stage-note").allInnerTexts()).map(plain);
    // Il netto e il carrello sono detti diversi dove sta il disegno: soldi ricevuti contro beni comprati.
    assert.deepEqual(notes, [
      "lo stipendio lordo più i contributi dell’azienda",
      "i soldi che si ricevono, da spendere",
      "beni e servizi comprati, senza le tasse nei prezzi: non sono soldi che si ricevono"
    ]);
  }
);

check(run, "VIA-03", "il lettore non scrive nulla, sceglie una tappa o rivede il viaggio nell’ultimo anno pubblicato", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(JOURNEY, { lang });
    await openAllDetails(page);
    assert.equal(await page.locator("main input, main textarea, main select, main form").count(), 0, `${lang}: campi o moduli`);
    const controls = await page
      .locator("main :is(button, select, [role='tab'], [role='radio'])")
      .evaluateAll(nodes =>
        nodes.filter(node => node.closest("details") === null).map(node => node.querySelector("[data-pick] > span")?.textContent ?? node.textContent)
      );
    // I quattro bottoni della prima domanda scelgono una tappa; «Rivedi» rifà il movimento. Nessuno
    // cambia una cifra.
    assert.deepEqual(
      controls.map(plain),
      lang === "it"
        ? ["Azienda", "Lordo", "Netto", "Acquisti", "Rivedi il viaggio dei 100 €"]
        : ["Company", "Gross", "Net", "Shopping", "Replay the journey of the €100"],
      `${lang}: comandi fuori dai dettagli`
    );
    if (lang === "it") {
      assert.match(await textOf(page, "#viaggio-intro-answer"), new RegExp(`^Nel ${journeyYear},`), "la prima domanda ha l'anno nella frase d'apertura");
      for (const id of JOURNEY_STEPS.filter(step => step !== "viaggio")) {
        const { label } = await answerOf(page, id);
        // La spesa pubblica per funzione esce più tardi degli stipendi: la domanda dice il suo anno.
        const expected = id === "servizi" ? euroJourney.spending.year : journeyYear;
        assert.ok(label.includes(String(expected)), `${id}: l'ultimo anno pubblicato (${label})`);
      }
    }
  }
});

check(
  run,
  "VIA-23",
  "cinque domande che si seguono, ognuna con risposta, un disegno e un solo «Dettagli, metodo e fonte» con fonte ↗ e file; niente righe di barre, riquadri o didascalie",
  async ({ open }) => {
    const page = await open(JOURNEY, { width: 1280, height: 900 });
    assert.deepEqual(
      (await page.locator(".thread-question").allInnerTexts()).map(plain),
      [1, 2, 3, 4, 5].map(n => `Domanda ${n} di 5`)
    );
    assert.deepEqual(await page.locator(".question-thread > li.thread-step").evaluateAll(items => items.map(item => item.id)), [
      "uscite",
      "servizi",
      "paesi",
      "stipendi"
    ]);
    assert.deepEqual((await page.locator(".question-thread h2").allInnerTexts()).map(plain), [
      `Gli altri ${100 - expectedWaterfall.residual} euro: quanti in contributi e quanti in tasse?`,
      "Contributi e tasse pagano la spesa pubblica: per che cosa?",
      "E negli altri paesi europei, quanto arriva in busta paga?",
      "E in Italia, con uno stipendio più basso o più alto?"
    ]);
    assert.equal(await page.locator(".analysis-card-dark").count(), 0, "nessuna scheda scura");
    assert.equal(await page.locator("main :is(.bar-rows, .card-callout, .card-caption)").count(), 0, "niente righe di barre, riquadri o didascalie");
    for (const id of JOURNEY_STEPS) {
      const one = journeyCard(page, id);
      // La prima domanda ha la risposta nella frase d'apertura, accanto: la scheda non la ripete.
      if (id === "viaggio") assert.equal(await one.locator(".playground-answer").count(), 0, "la risposta non si ripete nella scheda");
      else {
        const answer = await answerOf(page, id);
        assert.ok(answer.label !== "" && answer.value !== "", `${id}: la risposta (${answer.label} · ${answer.value})`);
      }
      assert.equal(
        await one.locator(":is(.journey-flow, .coin-stacks, .receipt, .rank-bars, .scale-bars)[data-reveal]").count(),
        1,
        `${id}: un disegno, che entra quando arriva in vista`
      );
      assert.equal(await one.locator(":scope > details.card-details").count(), 1, `${id}: un solo dettaglio`);
      const summary = one.locator(":scope > details.card-details > summary");
      const label = id === "viaggio" ? summary.locator(".source-line > span:first-child") : summary;
      assert.equal(plain(await label.innerText()), "Dettagli, metodo e fonte");
      if (id === "viaggio") assert.match(await summary.innerText(), /Eurostat .*Commissione europea/);
    }
    await openAllDetails(page);
    for (const id of JOURNEY_STEPS) {
      const body = journeyCard(page, id).locator(":scope > details.card-details .card-details-body");
      assert.match(plain(await body.innerText()), /Eurostat.+↗/, `${id}: la fonte con il suo link`);
      assert.equal(await body.locator('a[href="/data/euro-journey.json"][download]').count(), 1, `${id}: il file dei dati`);
      assert.match(plain(await body.innerText()), /portale/, `${id}: i calcoli del portale sono detti`);
    }
    assert.equal(await page.locator('.next-chapter a[href="/le-mie-tasse"]').count(), 1, "«Continua» verso /le-mie-tasse");
  }
);

// Il viaggio della prima domanda: per ogni tappa il nome, la cifra, e i pezzi del binario con la loro
// posizione, letti dal disegno.
interface JourneyStageShape {
  readonly name: string;
  readonly value: string;
  readonly answer: boolean;
  readonly track: { readonly left: number; readonly width: number };
  readonly keep: { readonly left: number; readonly width: number; readonly colour: string };
  readonly pieces: readonly { readonly id: string; readonly left: number; readonly width: number; readonly fresh: boolean }[];
  readonly outs: readonly string[];
  readonly ticks: readonly string[];
}

async function journeyStages(card: Locator): Promise<readonly JourneyStageShape[]> {
  return card.locator(".journey-flow > .journey-stage").evaluateAll(stages =>
    stages.map(stage => {
      const box = (node: Element | null): { left: number; width: number } => {
        const rect = node?.getBoundingClientRect();
        return { left: rect?.left ?? -1, width: rect?.width ?? -1 };
      };
      const keep = stage.querySelector(".journey-keep");
      return {
        name: stage.querySelector(".journey-stage-name")?.textContent ?? "",
        value: stage.querySelector(".journey-stage-value")?.textContent ?? "",
        answer: stage.classList.contains("is-answer"),
        track: box(stage.querySelector(".journey-track")),
        keep: { ...box(keep), colour: keep ? getComputedStyle(keep).backgroundColor : "" },
        pieces: [...stage.querySelectorAll(".journey-piece")].map(piece => ({
          id: [...piece.classList].find(name => name.startsWith("is-") && name !== "is-new")?.slice(3) ?? "",
          ...box(piece),
          fresh: piece.classList.contains("is-new")
        })),
        outs: [...stage.querySelectorAll(".journey-out")].map(out => out.textContent),
        ticks: [...stage.querySelectorAll(".journey-tick")].map(tick => tick.textContent)
      };
    })
  );
}

for (const theme of THEMES_BOTH) {
  check(
    run,
    "VIA-24",
    `domanda 1 (${theme}): quattro binari da 100 euro, ognuno con le uscite già tolte nello stesso punto, e il carrello nel colore della risposta`,
    async ({ open }) => {
      for (const width of [390, 1280]) {
        const page = await open(JOURNEY, { theme, width, height: 900 });
        const card = journeyCard(page, "viaggio");
        const stages = await journeyStages(card);
        assert.deepEqual(
          stages.map(stage => plain(stage.name)),
          ["Costo del lavoro", "Stipendio lordo", "Stipendio netto, in busta paga", "Nel carrello"]
        );
        assert.deepEqual(
          stages.map(stage => plain(stage.value)),
          expectedStages.map(value => `${value} €`)
        );
        assert.deepEqual(
          stages.map(stage => stage.answer),
          [false, false, false, true],
          "solo il carrello è la risposta"
        );
        const primary = await page.evaluate(() => {
          const probe = document.createElement("span");
          probe.style.color = "var(--primary)";
          document.body.append(probe);
          const colour = getComputedStyle(probe).color;
          probe.remove();
          return colour;
        });
        assert.equal(must(stages[3], "carrello").keep.colour, primary, "il carrello nel colore della risposta");
        // Le uscite di ogni tappa, nell'ordine del viaggio; quelle appena tolte sono tratteggiate in
        // primario e hanno la cifra sotto il loro pezzo.
        assert.deepEqual(
          stages.map(stage => stage.outs.map(plain)),
          [
            [],
            [`−${expectedWaterfall.outflows.employer} € contributi versati dall’azienda`],
            [`−${expectedWaterfall.outflows.employee} € contributi versati dal dipendente`, `−${expectedWaterfall.outflows.incomeTax} € imposta sul reddito`],
            [`−${expectedWaterfall.outflows.consumption} € tasse dentro i prezzi, quando si spende (IVA e accise)`]
          ]
        );
        assert.deepEqual(
          stages.map(stage => stage.pieces.filter(piece => piece.fresh).map(piece => piece.id)),
          [[], ["employer"], ["incomeTax", "employee"], ["consumption"]]
        );
        assert.deepEqual(
          stages.map(stage => stage.ticks.map(plain)),
          [
            [],
            [`−${expectedWaterfall.outflows.employer}`],
            [`−${expectedWaterfall.outflows.incomeTax}`, `−${expectedWaterfall.outflows.employee}`],
            [`−${expectedWaterfall.outflows.consumption}`]
          ]
        );
        // Ogni binario è largo 100 euro: quello che resta e le uscite sono lunghi quanto le loro cifre, e
        // un'uscita sta nello stesso punto in ogni tappa.
        const place = new Map<string, number>();
        const outflowOf = new Map<string, number>(OUTFLOW_IDS.map(id => [id, expectedWaterfall.outflows[id]]));
        for (const [index, stage] of stages.entries()) {
          const euro = stage.track.width / 100;
          assert.ok(Math.abs(stage.keep.width - must(expectedStages[index], "tappa") * euro) <= 1, `${stage.name}: quello che resta`);
          for (const piece of stage.pieces) {
            assert.ok(Math.abs(piece.width - must(outflowOf.get(piece.id), piece.id) * euro) <= 1, `${stage.name}: ${piece.id} lungo quanto la sua cifra`);
            const before = place.get(piece.id);
            if (before !== undefined) assert.ok(Math.abs(before - piece.left) <= 1, `${piece.id}: nello stesso punto in ogni tappa`);
            place.set(piece.id, piece.left);
          }
          const filled = stage.keep.width + stage.pieces.reduce((sum, piece) => sum + piece.width, 0);
          assert.ok(Math.abs(filled - stage.track.width) <= 1, `${stage.name}: il binario fa 100`);
        }
      }
    }
  );
}

check(run, "VIA-34", "domanda 1: «Rivedi il viaggio» rifà il distacco senza mai togliere i dati; con meno movimento non c'è", async ({ open }) => {
  const page = await open(JOURNEY, { width: 390, height: 844 });
  const button = page.locator("#viaggio .journey-replay");
  assert.ok(await button.isVisible(), "il bottone c'è");
  const size = must(await button.boundingBox(), "misura del bottone");
  assert.ok(size.height >= 44, `alto almeno 44 px (${size.height})`);
  const before = await journeyStages(journeyCard(page, "viaggio"));
  await button.click();
  assert.equal(await page.locator("#viaggio .journey-flow").getAttribute("data-replay"), "on");
  // Durante il movimento le tappe, le cifre e le lunghezze restano in vista: cambia solo il colore.
  for (const wait of [0, 300, 900]) {
    await page.waitForTimeout(wait);
    const shown = await page.locator("#viaggio .journey-stage").evaluateAll(stages => stages.map(stage => getComputedStyle(stage).opacity));
    assert.deepEqual(shown, ["1", "1", "1", "1"], `dopo ${wait} ms si vedono tutte le tappe`);
    const during = await journeyStages(journeyCard(page, "viaggio"));
    assert.deepEqual(
      during.map(stage => [stage.value, stage.keep.width, stage.pieces.map(piece => piece.width)]),
      before.map(stage => [stage.value, stage.keep.width, stage.pieces.map(piece => piece.width)]),
      "cifre e lunghezze non cambiano"
    );
  }
  assert.equal(
    plain(await textOf(page, "[data-journey-pick-live]")),
    plain((await page.locator('[data-pick-note="net"]').textContent()) ?? ""),
    "la scelta resta"
  );
  const still = await open(JOURNEY, { width: 390, height: 844, reducedMotion: "reduce" });
  assert.equal(await still.locator("#viaggio .journey-replay").isVisible(), false, "con meno movimento il bottone non c'è");
});

// La prima domanda: Azienda, Lordo, Netto, Acquisti. Si parte da Netto; ogni scelta preme il suo
// bottone, evidenzia la sua tappa e mette una frase sola nella riga che il lettore di schermo annuncia.
// Bottoni veri, da 44 px, da tastiera, e anche con meno movimento.
for (const lang of LANGS_BOTH) {
  check(run, "VIA-35", `domanda 1: Azienda, Lordo, Netto e Acquisti scelgono una tappa e la spiegano (${lang})`, async ({ open }) => {
    for (const reducedMotion of ["no-preference", "reduce"] as const) {
      const page = await open(JOURNEY, { lang, width: 390, height: 844, reducedMotion });
      const card = journeyCard(page, "viaggio");
      assert.equal(
        plain(await card.locator("#viaggio-step-title").innerText()),
        lang === "it" ? "Dei 100 € iniziali, quanto arriva in busta paga?" : "Of the starting €100, how much reaches the payslip?"
      );
      const group = card.locator("[data-journey-picker]");
      assert.equal(await group.getAttribute("role"), "group");
      const buttons = group.locator("button[data-pick]");
      assert.deepEqual(
        (await buttons.locator("span").allInnerTexts()).map(plain),
        lang === "it" ? ["Azienda", "Lordo", "Netto", "Acquisti"] : ["Company", "Gross", "Net", "Shopping"]
      );
      assert.deepEqual(
        (await buttons.locator("b").allInnerTexts()).map(plain),
        expectedStages.map(value => (lang === "it" ? `${value} €` : `€${value}`))
      );
      const live = card.locator("[data-journey-pick-live]");
      assert.equal(await live.getAttribute("aria-live"), "polite");
      const state = async (): Promise<{ pressed: string[]; picked: string[]; text: string }> => ({
        pressed: await buttons.evaluateAll(nodes => nodes.map(node => node.getAttribute("aria-pressed") ?? "")),
        picked: await card.locator(".journey-stage.is-picked").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-pick-stage") ?? "")),
        text: plain(await live.innerText())
      });
      const noteOf = async (pick: string): Promise<string> => plain(must(await card.locator(`[data-pick-note="${pick}"]`).textContent(), pick));
      // Si parte da Netto, e la sua frase (con la cifra della tappa) sta nel primo schermo del telefono.
      const start = await state();
      assert.deepEqual(start.pressed, ["false", "false", "true", "false"], "Netto premuto");
      assert.deepEqual(start.picked, ["net"]);
      assert.equal(start.text, await noteOf("net"));
      assert.ok(start.text.replace("€", "").startsWith(`${expectedStages[2]}`), `la frase di Netto comincia con la sua cifra: ${start.text}`);
      const box = must(await live.boundingBox(), "frase");
      assert.ok(box.y + box.height <= 844, `la prima risposta sta nel primo schermo a 390 × 844 (${box.y + box.height})`);
      const picks = ["company", "gross", "net", "shopping"] as const;
      for (const [index, pick] of picks.entries()) {
        const button = buttons.nth(index);
        const size = must(await button.boundingBox(), pick);
        assert.ok(size.height >= 44 && size.width >= 44, `${pick}: bersaglio da 44 px (${size.width} × ${size.height})`);
        assert.equal(await button.evaluate(node => node.tagName), "BUTTON");
        await button.click();
        const now = await state();
        assert.deepEqual(
          now.pressed,
          picks.map(id => String(id === pick)),
          `${pick}: aria-pressed`
        );
        assert.deepEqual(now.picked, [pick], `${pick}: la sua tappa evidenziata`);
        assert.equal(now.text, await noteOf(pick), `${pick}: la sua frase`);
        assert.ok(/\d/.test(now.text), `${pick}: la frase ha le cifre del disegno`);
      }
      // Da tastiera: Tab porta sui bottoni, Invio e spazio scelgono.
      await buttons.nth(0).focus();
      await page.keyboard.press("Enter");
      assert.deepEqual((await state()).picked, ["company"], "Invio sceglie");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Space");
      assert.deepEqual((await state()).picked, ["gross"], "Tab e spazio scelgono il bottone dopo");
      // Le frasi nascoste tengono il posto ma restano fuori dal lettore di schermo.
      assert.equal(await card.locator(".journey-pick-note[hidden]").count(), 4);
    }
  });
}

check(
  run,
  "VIA-26",
  "i dettagli della domanda 1: il caso P1_NCH_AW100 in importi annui dalla fonte, media e mediana spiegate, il carrello senza arrotondamento",
  async ({ open }) => {
    const page = await open(JOURNEY);
    await openAllDetails(page);
    const body = journeyCard(page, "viaggio").locator(".card-details-body");
    const text = plain(await body.innerText());
    assert.match(text, /P1_NCH_AW100/);
    assert.match(text, /caso modellato, non una busta paga osservata/);
    assert.match(text, /single senza figli con il 100% del salario medio/);
    assert.equal(await body.locator('a[href="/vocabolario#media"]').count(), 1);
    assert.equal(await body.locator('a[href="/vocabolario#mediana"]').count(), 1);
    const rows = await body
      .locator("table.journey-case tbody tr")
      .evaluateAll(items => items.map(item => ({ name: item.querySelector("th")?.textContent ?? "", value: item.querySelector("td")?.textContent ?? "" })));
    assert.deepEqual(
      rows.map(row => plain(row.name)),
      ["Persona", "Salario lordo annuo", "Costo annuo per il datore di lavoro", "Come si spende il netto"]
    );
    assert.equal(plain(must(rows[0], "persona").value), "Single senza figli");
    assert.equal(plain(must(rows[1], "lordo").value), `${integerFormat.format(expectedEarnings.gross)} €`);
    assert.equal(
      plain(must(rows[2], "costo").value),
      `${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" }).format(expectedEarnings.labourCost)} €`
    );
    assert.ok(
      text.includes(
        `Senza arrotondare le uscite, i beni nel carrello sono ${oneDecimal.format((averageJourney.goods / averageJourney.labourCost) * 100)} € su 100.`
      ),
      "il carrello con un decimale"
    );
  }
);

check(
  run,
  "VIA-32",
  "domanda 2: quattro pile di monete, una per uscita arrotondata, nell'ordine del viaggio sotto «Contributi» e «Tasse», alte quanto i loro euro; insieme fanno la cifra della domanda, e con il carrello 100",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(JOURNEY, { width, height: 900 });
      const card = journeyCard(page, "uscite");
      const total = expectedOutflows.reduce((sum, amount) => sum + amount, 0);
      assert.equal(total + expectedWaterfall.residual, 100, "le uscite stampate e il carrello fanno 100");
      assert.equal(plain(await page.locator("#uscite-title").innerText()), `Gli altri ${total} euro: quanti in contributi e quanti in tasse?`);
      await card.locator(".coin-stacks").scrollIntoViewIfNeeded();
      await settle(page);
      // Una pila per uscita, e nessuna per il carrello: la domanda chiede degli altri euro, e le pile
      // fanno quella cifra.
      const piles = await coinPilesShape(card.locator(".coin-stacks"));
      assertCoinPiles(piles, expectedOutflows, `VIA-32 a ${width} px`, null);
      assert.deepEqual(
        piles.map(pile => plain(pile.figure)),
        expectedOutflows.map(amount => `${amount} €`)
      );
      assert.deepEqual(
        piles.map(pile => plain(pile.name)),
        ["Contributi azienda", "Contributi dipendente", "Imposta sul reddito", "Tasse dentro i prezzi"]
      );
      // I due gruppi sopra le pile: ognuno largo quanto le sue due pile, con la loro somma.
      const groups = await card
        .locator(".journey-groups > p")
        .evaluateAll(items =>
          items.map(item => ({ text: item.textContent, left: item.getBoundingClientRect().left, right: item.getBoundingClientRect().right }))
        );
      const { employer, employee, incomeTax, consumption } = expectedWaterfall.outflows;
      assert.deepEqual(
        groups.map(group => plain(group.text)),
        [`Contributi ${employer + employee} €per pensioni, malattia, maternità`, `Tasse ${incomeTax + consumption} €per tutti i servizi pubblici`]
      );
      const columns = await card
        .locator(".coin-stack")
        .evaluateAll(items => items.map(item => item.getBoundingClientRect()).map(box => ({ left: box.left, right: box.right })));
      assert.ok(
        Math.abs(must(groups[0], "contributi").left - must(columns[0], "prima pila").left) <= 1 &&
          Math.abs(must(groups[0], "contributi").right - must(columns[1], "seconda pila").right) <= 1,
        `a ${width} px «Contributi» sta sopra le prime due pile`
      );
      assert.ok(
        Math.abs(must(groups[1], "tasse").left - must(columns[2], "terza pila").left) <= 1 &&
          Math.abs(must(groups[1], "tasse").right - must(columns[3], "quarta pila").right) <= 1,
        `a ${width} px «Tasse» sta sopra le ultime due`
      );
      assert.equal(new Set(piles.map(pile => Math.round(pile.bottom))).size, 1, `a ${width} px le quattro pile stanno su una riga, con la stessa base`);
      // Nessun nome si spezza a metà parola: ogni parola sta nella colonna della sua pila.
      const broken = await card.locator(".coin-name").evaluateAll(
        names =>
          names.filter(name => {
            const range = document.createRange();
            const text = name.firstChild;
            const content = text?.textContent;
            if (text === null || content == null) return false;
            const words = [...content.matchAll(/\S+/g)];
            return words.some(word => {
              range.setStart(text, word.index);
              range.setEnd(text, word.index + word[0].length);
              return range.getClientRects().length > 1;
            });
          }).length
      );
      assert.equal(broken, 0, `a ${width} px nessun nome spezzato a metà parola`);
      const answer = await answerOf(page, "uscite");
      assert.equal(answer.value, `${employer + employee} € e ${incomeTax + consumption} €`, "le due somme sono la risposta");
      assert.equal(answer.label, `Contributi e tasse, ${journeyYear}`);
    }
  }
);

check(run, "VIA-25", "i dettagli della domanda 2: euro l'anno, quote con un decimale e cifre del disegno, con il carrello come residuo", async ({ open }) => {
  const page = await open(JOURNEY);
  await openAllDetails(page);
  const table = journeyCard(page, "uscite").locator('[data-journey-table="steps"] table');
  assert.deepEqual((await table.locator("thead th").allInnerTexts()).map(plain), ["Passaggio", "Euro l’anno", "Su 100", "Nel disegno"]);
  const cells = await table.locator("tbody tr").evaluateAll(rows => rows.map(row => [...row.children].map(cell => cell.textContent)));
  const labour = must(cells[0], "riga del costo del lavoro").map(cell => plain(cell));
  assert.equal(labour[0], "Costo del lavoro");
  assert.equal(italianNumber(labour[1] ?? ""), Math.round(expectedEarnings.labourCost));
  const names = cells.map(row => plain(row[0] ?? ""));
  assert.ok(names.includes("Salario lordo") && names.includes("Salario netto"), "il lordo e il netto, che il disegno non nomina");
  const last = must(cells.at(-1), "riga del carrello").map(cell => plain(cell));
  assert.equal(last[0], "Beni e servizi nel carrello");
  assert.equal(last[3], `${expectedWaterfall.residual}, il residuo`);
  assert.equal(italianNumber(last[2] ?? ""), Number(oneDecimal.format((averageJourney.goods / averageJourney.labourCost) * 100).replace(",", ".")));
  const method = plain(await journeyCard(page, "uscite").locator(".card-details-body").innerText());
  assert.match(method, /calcolo del portale/);
  assert.match(method, /stima del portale/);
  assert.match(method, /arrotonda a euro interi le quattro uscite, ciascuna per conto suo/);
  assert.match(method, /i beni nel carrello sono il residuo/);
});

check(
  run,
  "VIA-33",
  "domanda 5: la busta paga di tre stipendi del modello Eurostat, ognuno con la sua barra su una scala da 0 a 100 euro; il medio ha la cifra di «Netto»",
  async ({ open }) => {
    const page = await open(JOURNEY);
    const card = journeyCard(page, "stipendi");
    await card.locator(".scale-bars").scrollIntoViewIfNeeded();
    await settle(page);
    const rows = await scaleBarRows(card);
    assert.equal(rows.length, expectedCases.length);
    const words = ["Basso, un terzo sotto il medio", "Medio", "Alto, due terzi sopra il medio"];
    for (const [index, expected] of expectedCases.entries()) {
      const row = must(rows[index], `barra ${index + 1}`);
      assert.equal(plain(row.name), `${must(words[index], "nome")}: ${integerFormat.format(expected.gross)} € lordi l’anno`);
      assert.equal(plain(row.value), `${expected.net} € su 100`);
      assert.ok(Math.abs(row.fill - expected.net) <= 0.5, `${row.name}: barra piena al ${row.fill}%, attesa al ${expected.net}%`);
      assert.ok(row.answer, "«pieno» ha un colore solo: arriva in busta paga");
    }
    assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(plain), ["0", "50", "100 €"]);
    assert.ok(plain(await card.locator(".chart-axis-title").innerText()).length > 0, "la scala dice che cosa misura");
    assert.equal(must(expectedCases[1], "medio").net, expectedStages[2], "lo stipendio medio ha la cifra della prima domanda");
    const casesAnswer = await answerOf(page, "stipendi");
    assert.equal(casesAnswer.value, `${must(expectedCases[0], "basso").net} € contro ${must(expectedCases.at(-1), "alto").net} €`);
    // Quote su 100: la nota dice che in euro l'anno con lo stipendio alto arriva di più.
    assert.match(casesAnswer.note, /^In un anno però con lo stipendio alto arriva di più: circa [\d.]+ € netti, contro [\d.]+ €\.$/);
    await openAllDetails(page);
    const body = card.locator(".card-details-body");
    assert.match(plain(await body.innerText()), /il 67% e il 167% del salario medio/);
    assert.match(
      plain(await body.innerText()),
      /Fra i tre casi cambia soprattutto l’imposta sul reddito: \d+ euro su 100 con lo stipendio basso, \d+ con il medio, \d+ con l’alto\./
    );
    const cases = await body.locator('[data-journey-table="cases"] tbody th').allInnerTexts();
    assert.deepEqual(
      cases.map(name => plain(name).split(" (")[0]),
      ["Stipendio basso, 67% del medio", "Stipendio medio", "Stipendio alto, 167% del medio"]
    );
  }
);

check(run, "VIA-36", "domanda 3: lo scontrino di 100 euro di spesa pubblica, dalla voce più grande, con il totale che torna", async ({ open }) => {
  const uses = useShares(euroJourney.spending);
  const top = must(uses[0], "voce più grande");
  for (const width of [390, 1280]) {
    const page = await open(JOURNEY, { width, height: 900 });
    const card = journeyCard(page, "servizi");
    await card.locator(".receipt").scrollIntoViewIfNeeded();
    await settle(page);
    const lines = await receiptLines(card.locator(".receipt"));
    const items = lines.slice(0, uses.length);
    assert.deepEqual(
      items.map(line => plain(line.figure)),
      uses.map(use => oneDecimal.format(use.euros)),
      `a ${width} px le voci dalla più grande`
    );
    for (const [index, use] of uses.entries()) {
      const line = must(items[index], use.id);
      assert.ok(Math.abs(line.bar - (use.share / top.share) * 100) <= 1.5, `${line.name}: barretta al ${line.bar}%`);
    }
    // Le cifre stampate, con la riga che somma il resto, fanno il totale.
    assert.equal(lines.length, uses.length + 1, "le voci e la riga del resto");
    assert.ok(must(lines.at(-1), "resto").rest, "l'ultima riga somma le altre voci");
    assert.equal(
      lines.reduce((sum, line) => sum + Math.round(italianNumber(line.figure) * 10), 0),
      1000,
      "le righe fanno il totale"
    );
    assert.equal(plain(await card.locator(".receipt-total > b").innerText()), "100,0 €");
    const answer = await answerOf(page, "servizi");
    assert.equal(answer.value, `${oneDecimal.format(top.euros)} €`);
    assert.equal(answer.label, `Pensioni e anziani: la voce più grande, ${euroJourney.spending.year}`);
    assert.equal(answer.note, "ogni 100 euro spesi da Stato, Regioni, Comuni ed enti di previdenza.");
    await openAllDetails(page);
    assert.match(plain(await card.locator(".card-details-body").innerText()), /Non è la strada dei \d+ euro della domanda prima: nessuna fonte la dice\./);
  }
});

check(run, "VIA-37", "domanda 4: la busta paga nei 27 paesi dell'UE, dal netto più alto, con l'Italia in primario e la linea dell'UE", async ({ open }) => {
  const ranked = countryShares(euroJourney.countries.rows);
  const place = ranked.findIndex(row => row.geo === "IT");
  const eu = (euroJourney.countries.eu.net / euroJourney.countries.eu.labourCost) * 100;
  for (const width of [390, 1280]) {
    const page = await open(JOURNEY, { width, height: 900 });
    const card = journeyCard(page, "paesi");
    await card.locator(".rank-bars").scrollIntoViewIfNeeded();
    await settle(page);
    const shape = await rankBarsShape(card.locator(".rank-bars"));
    assertRankBars(
      shape,
      ranked.map(row => row.net),
      eu,
      place,
      `VIA-37 a ${width} px`
    );
    assert.deepEqual(
      shape.rows.map(row => plain(row.value)),
      ranked.map(row => `${Math.round(row.net)} €`)
    );
    assert.equal(must(shape.rows[place], "Italia").name, "Italia");
    const answer = await answerOf(page, "paesi");
    assert.equal(answer.value, `${must(expectedStages[2], "netto")} €`, "la stessa busta paga della prima domanda");
    assert.equal(
      answer.note,
      `Nell’UE ${Math.round(eu)} €, sempre per una persona single con lo stipendio medio del suo paese. L’Italia è ${place + 1}ª su 27.`
    );
  }
});

check(
  run,
  "VIA-27",
  "dettagli della domanda 2: le tasse dentro 100 euro spesi, la media di tutti gli acquisti per prima e come risposta, poi dal prezzo con più tasse",
  async ({ open }) => {
    const page = await open(JOURNEY);
    await openAllDetails(page);
    const card = page.locator("#uscite-dettagli #prezzi");
    assert.equal(plain(await card.locator("h3").innerText()), "Quante tasse ci sono in quello che si compra?");
    await card.locator(".scale-bars").scrollIntoViewIfNeeded();
    await settle(page);
    const rows = await scaleBarRows(card);
    assert.equal(rows.length, expectedPrices.length, "solo i panieri con il dato nel disegno");
    assert.doesNotMatch(rows.map(row => row.value).join(" "), /n\.d\.|n\/a/);
    assert.equal(plain(must(rows[0], "prima barra").name), "In media, su tutti gli acquisti");
    for (const [index, share] of expectedPrices.entries()) {
      const row = must(rows[index], `barra ${index + 1}`);
      assert.equal(plain(row.value), `${oneDecimal.format(share)} €`, `${row.name}: la quota del modello`);
      assert.ok(Math.abs(row.fill - share) <= 0.5, `${row.name}: barra piena al ${row.fill}%, attesa al ${share.toFixed(1)}%`);
    }
    // La media è la risposta, in primario; le altre spese nel colore di contesto. Nessuna riga in più sulle
    // barre: un tratteggio senza nome fermava i lettori.
    assert.deepEqual(
      rows.map(row => row.answer),
      expectedPrices.map((_, index) => index === 0)
    );
    assert.equal(await card.locator(".scale-bar-track > :not(.scale-bar-fill)").count(), 0, "sul binario solo la parte piena");
    const others = rows.slice(1).map(row => italianNumber(row.value));
    assert.deepEqual(
      others,
      [...others].sort((left, right) => right - left),
      "dopo la media, dal prezzo con più tasse"
    );
    assert.deepEqual((await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(plain), ["0", "50", "100 €"]);
    // La nuova base è detta prima delle barre, e la media è riportata ai soldi netti della prima domanda.
    assert.equal(
      plain(await card.locator(":scope > p").first().innerText()),
      `Tasse dentro 100 euro spesi in negozio, in media, ${journeyYear}: ${oneDecimal.format(must(expectedPrices[0], "media"))} €. Sui ${must(expectedStages[2], "netto")} € netti dello stipendio medio sono circa ${expectedWaterfall.outflows.consumption} €. Qui i 100 € sono quelli spesi in negozio, non quelli dell’azienda.`
    );
  }
);

check(
  run,
  "VIA-28",
  "i dettagli della domanda 2 sui prezzi: il metodo, il litro di benzina, la tabella dei panieri con gli scenari e le aliquote IVA con la norma su Normattiva o EUR-Lex",
  async ({ open }) => {
    const page = await open(JOURNEY);
    await openAllDetails(page);
    const body = page.locator("#uscite-dettagli #prezzi");
    const text = plain(await body.innerText());
    assert.match(text, /IVA e le accise \(le imposte su carburanti, alcol e tabacchi\)/);
    assert.match(text, /scenari del modello, non abitudini osservate delle famiglie/);
    assert.match(
      plain(await body.locator("[data-journey-litre]").innerText()),
      /^Un litro di benzina nel \d{4} costava in media .+ la divisione fra accisa e IVA è del portale\.$/
    );
    assert.equal(await body.locator('[data-journey-table="baskets"] tbody tr').count(), BASKET_IDS.length);
    assert.deepEqual((await body.locator('[data-journey-table="baskets"] thead th').allInnerTexts()).map(plain), [
      "Che cosa si compra",
      "Tasse su 100 euro spesi",
      "Tasse su 100 di costo del lavoro",
      "Beni su 100 di costo del lavoro"
    ]);
    const links = await body.locator("[data-journey-laws] li a").evaluateAll(anchors => anchors.map(anchor => anchor.getAttribute("href") ?? ""));
    assert.ok(links.length >= 5, `aliquote e norme: ${links.length}`);
    for (const href of links) {
      const url = new URL(href);
      assert.ok(url.hostname === "www.normattiva.it" || url.hostname === "eur-lex.europa.eu", href);
      if (url.hostname === "www.normattiva.it") assert.ok(href.endsWith("!vig=2025-12-31"), href);
    }
  }
);

// Una prova per indirizzo: tutte in una sola sfioravano il limite di tempo.
for (const [path, id] of [
  [`${JOURNEY}#journey-coins`, "viaggio"],
  [`${JOURNEY}?anno=2015#journey-fuel`, "prezzi"],
  [`${JOURNEY}#journey-carts`, "prezzi"],
  [`${JOURNEY}#carrelli`, "prezzi"],
  [`${JOURNEY}#prezzi`, "prezzi"],
  [`${JOURNEY}#prezzi-dettagli`, "prezzi"],
  [`${JOURNEY}#stipendio-medio`, "stipendi"]
] as const) {
  check(run, "VIA-29", `il link della pagina di prima ${path} porta alla domanda giusta, e ?anno= esce dall'indirizzo`, async ({ open }) => {
    const page = await open(path, { width: 1280, height: 900 });
    await settleScroll(page);
    const url = new URL(page.url());
    assert.equal(url.hash, `#${id}`, `${path}: ${page.url()}`);
    assert.equal(url.searchParams.has("anno"), false, `${path}: ?anno= esce dall'indirizzo`);
    if (id === "prezzi") assert.ok(await page.locator("#prezzi").isVisible(), `${path}: i dettagli si aprono da soli`);
    const top = await page.locator(`#${id}`).evaluate(element => element.getBoundingClientRect().top);
    assert.ok(top > -10 && top < 400, `${path}: la domanda è in vista (${Math.round(top)} px)`);
  });
}

for (const theme of THEMES_BOTH) {
  check(run, "VIA-15", `a 390 px (${theme}) con tutti gli «apri» aperti: nessuno scorrimento orizzontale, nessuna didascalia tagliata`, async ({ open }) => {
    for (const lang of LANGS_BOTH) {
      const page = await open(JOURNEY, { lang, theme, width: 390, height: 844 });
      await openAllDetails(page);
      assert.equal((await horizontalOverflow(page)).overflows, false, `${lang}: scorrimento orizzontale`);
      const clipped = await page
        .locator("main :is(.scroll-table-caption, .journey-stage-head, .journey-out, .journey-groups > p, .unit-key)")
        .evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent.trim().slice(0, 60)));
      assert.deepEqual(clipped, [], `${lang}: didascalie tagliate`);
    }
  });
}

toConfirm(
  run,
  "VIA-30",
  "senza euro-journey.json frasi e disegni restano quelli dell'HTML, le tabelle dicono che non sono disponibili",
  async ({ open, observe }) => {
    const page = await open(JOURNEY, { prepare: target => blockSnapshot(target, "euro-journey"), waitForData: false });
    await openAllDetails(page);
    await page.locator('[data-journey-table="steps"]').filter({ hasText: "non è disponibile" }).waitFor();
    const message = plain(await page.locator('[data-journey-table="steps"]').innerText());
    observe("tabella", message);
    assert.match(message, /la tabella non è disponibile/);
    assert.match(await textOf(page, "#viaggio-intro-answer"), /circa \d+ restano nel carrello/);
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
  const broken = await page.locator("main").evaluate(root => {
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

check(run, "VIA-31", "mai «100 euro di lavoro» né il carrello come denaro che «arriva» (IT e EN)", async ({ open }) => {
  for (const lang of LANGS_BOTH) {
    const page = await open(JOURNEY, { lang });
    const text = await allText(page);
    if (lang === "it") {
      assert.ok(!/euro di lavoro|euro del tuo lavoro|100 di lavoro/i.test(text), "it: «100 euro di lavoro»");
      assert.ok(!/arrivano nel carrello|arriva nel carrello/i.test(text), "it: il carrello non è denaro che arriva");
    } else {
      assert.ok(!/euros of (your )?work/i.test(text), "en: «100 euros of work»");
      assert.ok(!/reach(es|ing)? the (shopping )?(cart|basket)/i.test(text), "en: il carrello non è denaro che arriva");
    }
  }
});

// Non verificabili da un browser (nel rapporto):
//  - VOC-16: che i collegamenti alle fonti esterne (RGS, Normattiva, Agenzia delle Entrate, Eurostat,
//    ISTAT, Banca d'Italia, CPT) rispondano: si controlla il dominio e il protocollo, non la rete.
// FINE-DEL-FILE
