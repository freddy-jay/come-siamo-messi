// I controlli di docs/comportamento-atteso.md per /pensioni (PEN), /lavoro (LAV), /crescita (CRE) e
// /pressione-fiscale (PRF) (le ultime tre sul modello A2 dal 29 ottobre 2026). I numeri attesi si ricavano da public/data/pensions.json e come-va.json
// con le funzioni pure del sito (workersRatio, governmentSpan…), non si scrivono a mano: la
// prossima sincronizzazione li cambia. Gli strumenti di misura comuni stanno in harness.ts; qui
// ci sono solo i comandi di queste pagine (le schede leggere di D38, «Tutti gli anni», il governo).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import { must } from "../../src/site/errors.ts";
import { quarterPeriod } from "../../src/site/come-va-model.ts";
import type { Period } from "../../src/site/come-va-model.ts";
import { workersBreaks, workersRatio } from "../../src/site/pensions-model.ts";
import { numberFormat } from "../../src/site/text.ts";
import { isComeVaSnapshot, isPensionsSnapshot } from "../../src/site/types.ts";
import type { ComeVaSnapshot, Government, PensionsSnapshot } from "../../src/site/types.ts";
import {
  LANGS,
  THEMES,
  VALUE_SWITCH,
  check,
  euroSwitchChecked,
  firstScreen,
  horizontalOverflow,
  openAllDetails,
  scrollToTop,
  settle,
  sharedUrls,
  startCompare,
  startE2E,
  toggleEuroSwitch,
  valueSwitch
} from "./harness.ts";
import type { Lang } from "./harness.ts";
import { E2EError, PROJECT_ROOT } from "./services.ts";

const run = await startE2E();

// ─── Dati e formati ──────────────────────────────────────────────────────────────────────────

async function loadSnapshot<T>(name: string, guard: (value: unknown) => value is T): Promise<T> {
  const parsed: unknown = JSON.parse(await readFile(join(PROJECT_ROOT, "public", "data", `${name}.json`), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

const pensions: PensionsSnapshot = await loadSnapshot("pensions", isPensionsSnapshot);
const comeVa: ComeVaSnapshot = await loadSnapshot("come-va", isComeVaSnapshot);

const MINUS = String.fromCharCode(0x2212);

// Spazi indivisibili e a capo ridotti a uno spazio: si confronta il testo che si legge.
function norm(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

const FORMATS = {
  it: {
    whole: numberFormat("it-IT", { maximumFractionDigits: 0 }),
    one: numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    two: numberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  },
  en: {
    whole: numberFormat("en-GB", { maximumFractionDigits: 0 }),
    one: numberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    two: numberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
} as const;

function billions(value: number): string {
  return `${FORMATS.it.one.format(value / 1e9)} mld €`;
}

// La scheda leggera di D38 (spec-semplificazione, regola 8): sta in circa 0,8 di schermo a 390 px.
const LIGHT_CARD_MAX = 675;

// ─── Comandi delle schede di /pensioni ───────────────────────────────────────────────────────

// Le schede di /pensioni dopo D38: tre in vista (spesa, occupati per pensionato, finanziamento) e la
// scheda delle previsioni dentro «Altre domande sulle pensioni». «Quanti beneficiari» è stata tolta.
const SCENE_CARD = {
  spend: "#pensions-playground",
  workers: "#pensions-workers",
  funding: "#pensions-funding",
  retirement: "#pensions-retirement"
} as const;
type Scene = keyof typeof SCENE_CARD;
const SCENES: readonly Scene[] = ["spend", "workers", "funding", "retirement"];

function card(page: Page, scene: Scene): Locator {
  return page.locator(SCENE_CARD[scene]);
}

// Il testo che si legge (nascosto escluso), con gli spazi ridotti.
async function readText(locator: Locator): Promise<string> {
  return norm(await locator.innerText());
}

// Anche il testo dentro un <details> chiuso.
async function allText(locator: Locator): Promise<string> {
  return norm((await locator.textContent()) ?? "");
}

function sliderOf(scene: Locator): Locator {
  return scene.locator('.stage-echart[role="slider"]');
}

// Apre «Dettagli, metodo e fonte» della scheda col suo sommario, come il lettore (D38: cifre di
// contorno, confronto, tabella, metodo, fonte e «Condividi» stanno tutti lì dentro).
async function openDetails(scene: Locator): Promise<Locator> {
  const details = scene.locator("details.card-details").first();
  if (!(await details.evaluate(node => node instanceof HTMLDetailsElement && node.open))) {
    await details.locator(":scope > summary").click();
  }
  await settle(scene.page());
  return details;
}

// Apre «Altre domande sulle pensioni», dove stanno la scheda del bilancio dello Stato e le previsioni.
async function openMoreQuestions(page: Page): Promise<void> {
  const more = page.locator("#pension-more");
  if (!(await more.evaluate(node => node instanceof HTMLDetailsElement && node.open))) await more.locator(":scope > summary").click();
  await settle(page);
}

// L'anno scelto di una scheda: l'ultimo anno dell'etichetta della risposta («2024, spesa…», oppure
// «Dal 1990 al 2024, spesa…» quando la cifra è la variazione dal primo anno).
async function answerYear(scene: Locator): Promise<number> {
  const label = await scene.locator("[data-playground-answer] span").first().innerText();
  return Number(must([...label.matchAll(/\d{4}/g)].at(-1), `anno nell'etichetta «${label}»`)[0]);
}

// «Tutti gli anni ▾» dentro i dettagli (D38: è l'unico comando dell'anno), poi l'anno nell'elenco.
async function pickYearFromMenu(scene: Locator, year: number): Promise<void> {
  await openDetails(scene);
  await scene.locator("[data-all-years]").first().click();
  await scene.locator(`.year-picker .year-chip[data-year="${year}"]:visible`).first().click();
  await settle(scene.page());
  const left = scene.locator(".year-picker:visible");
  if ((await left.count()) > 0) await scene.page().keyboard.press("Escape");
  await settle(scene.page());
}

// Sceglie un anno: le frecce sul grafico, se la scheda ha la serie, altrimenti «Tutti gli anni».
async function pickYear(scene: Locator, year: number): Promise<void> {
  const slider = sliderOf(scene);
  if ((await slider.count()) > 0) {
    await slider.focus();
    for (let step = 0; step < 90; step += 1) {
      const now = Number(await slider.getAttribute("aria-valuenow"));
      if (now === year) break;
      await slider.press(now < year ? "ArrowRight" : "ArrowLeft");
    }
    await settle(scene.page());
  } else {
    await pickYearFromMenu(scene, year);
  }
  assert.equal(await answerYear(scene), year, `la scheda dovrebbe essere sul ${year}`);
}

// «Confronta due anni» fra due anni, dentro i dettagli: restituisce il testo del pannello.
async function compareYears(scene: Locator, from: number, to: number): Promise<string> {
  await openDetails(scene);
  if (!(await scene.locator("[data-compare-from]").isVisible())) await startCompare(scene);
  await scene.locator("[data-compare-from]").selectOption(String(from));
  await scene.locator("[data-compare-to]").selectOption(String(to));
  const panel = scene.locator(".timeline-compare");
  await panel.waitFor({ state: "visible" });
  return readText(panel);
}

// Passa il mouse sul grafico finché l'anno sotto il puntatore è quello cercato (il passaggio sceglie
// l'anno, come il tocco). Restituisce il testo del suggerimento che compare.
async function hoverYear(scene: Locator, year: number): Promise<string> {
  const page = scene.page();
  const slider = sliderOf(scene);
  await slider.scrollIntoViewIfNeeded();
  const box = must(await slider.boundingBox(), "riquadro del grafico");
  const y = box.y + box.height / 2;
  for (let x = box.x + 20; x < box.x + box.width - 4; x += 3) {
    await page.mouse.move(x, y);
    if (Number(await slider.getAttribute("aria-valuenow")) === year) {
      return slider.evaluate(node => {
        const tips = [...node.querySelectorAll("div")].filter(div => div.children.length === 0 || div.querySelector("br") !== null);
        return tips.map(div => div.textContent.replace(/\s+/g, " ").trim()).join(" | ");
      });
    }
  }
  throw new E2EError(`il mouse non ha trovato il ${year} sul grafico`);
}

// I segni tratteggiati davvero disegnati (la serie degli anni scoperti c'è sempre, vuota).
async function dashedLines(scene: Locator): Promise<number> {
  return scene
    .locator("svg path[stroke-dasharray]")
    .evaluateAll(paths => paths.filter(path => path.getBoundingClientRect().width > 2 || path.getBoundingClientRect().height > 2).length);
}

// Comandi visibili (button, select, input, summary) di <main> che toccano la prima schermata.
// allowed: un contenitore i cui comandi sono ammessi nella prima schermata; vuoto = nessuno.
async function controlsInFirstScreen(page: Page, allowed = ""): Promise<readonly string[]> {
  return page.evaluate(
    within =>
      [...document.querySelectorAll('main :is(button, select, input:not([type="hidden"]), summary)')]
        .filter(element => within === "" || element.closest(within) === null)
        .filter(element => element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
        .filter(element => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight - 1;
        })
        .map(element => `${element.tagName.toLowerCase()}${element.id === "" ? "" : `#${element.id}`} «${element.textContent.trim().slice(0, 30)}»`),
    allowed
  );
}

// Premere «Condividi» dentro i dettagli della scheda e leggere l'indirizzo copiato.
async function shareCard(scene: Locator): Promise<URL> {
  await openDetails(scene);
  await scene.locator(".playground-share").click();
  return new URL(must((await sharedUrls(scene.page())).at(-1), "indirizzo condiviso"));
}

// ─── /pensioni ───────────────────────────────────────────────────────────────────────────────

const WORKERS = pensions.workersAndPensioners;

function ratioIn(year: number): number {
  const row = must(
    WORKERS.find(item => item.year === year),
    `riga del ${year}`
  );
  return must(workersRatio(row), `rapporto occupati/pensionati del ${year}`);
}

const LATEST_SPEND = must(pensions.expenditure.at(-1), "ultimo anno della spesa");
const LATEST_RATIO_YEAR = must(WORKERS.filter(row => workersRatio(row) !== null).at(-1), "ultimo anno col rapporto").year;
const FIRST_EMPLOYED_YEAR = must(
  WORKERS.find(row => row.employed !== null),
  "primo anno degli occupati"
).year;
const LATEST_PENSIONERS_YEAR = must(WORKERS.filter(row => row.pensioners !== null).at(-1), "ultimo anno dei pensionati").year;
const FIRST_WORKERS_YEAR = must(WORKERS[0], "primo anno dell'asse").year;
const LAST_WORKERS_YEAR = must(WORKERS.at(-1), "ultimo anno dell'asse").year;

check(run, "PEN-01", "l'h1 è «Quanto costano le pensioni e chi le paga?», e la gemella inglese ha la sua domanda", async ({ open }) => {
  const italian = await firstScreen(await open("/pensioni"));
  assert.equal(italian.h1, "Quanto costano le pensioni e chi le paga?");
  const english = await firstScreen(await open("/pensioni", { lang: "en" }));
  assert.equal(english.h1, english.menuQuestion);
  assert.notEqual(english.h1, italian.h1);
});

check(run, "PEN-02", "la prima frase dà l'ultimo anno pubblicato da Eurostat, in euro come pubblicati, uguale allo snapshot", async ({ open }) => {
  for (const theme of THEMES) {
    const page = await open("/pensioni", { theme });
    const sentence = await readText(page.locator("#pensioni-intro-answer"));
    assert.equal(sentence, `Nel ${LATEST_SPEND.year} in Italia le pensioni sono costate ${billions(LATEST_SPEND.total)}.`);
  }
  const english = await open("/pensioni", { lang: "en" });
  const englishSentence = await readText(english.locator("#pensioni-intro-answer"));
  assert.ok(englishSentence.includes(String(LATEST_SPEND.year)) && englishSentence.includes(FORMATS.en.one.format(LATEST_SPEND.total / 1e9)), englishSentence);
});

// D38: il commutatore «Come pubblicato / Rivalutato a oggi» è uno solo, nell'apertura della pagina.
check(run, "PEN-02", "con «Rivalutato a oggi» scelto la frase non cambia cifra", async ({ open }) => {
  const page = await open("/pensioni");
  const before = await readText(page.locator("#pensioni-intro-answer"));
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  assert.equal(await euroSwitchChecked(valueSwitch(page)), "true");
  assert.equal(await readText(page.locator("#pensioni-intro-answer")), before);
});

check(run, "PEN-03", "dopo la frase c'è ESSPROS spiegato fra parentesi e quella che nel bilancio dello Stato ne passa solo una parte", async ({ open }) => {
  const page = await open("/pensioni");
  const section = await readText(page.locator("#pensioni"));
  const sentence = `Nel ${LATEST_SPEND.year} in Italia le pensioni sono costate ${billions(LATEST_SPEND.total)}.`;
  const afterAnswer = section.slice(section.indexOf(sentence) + sentence.length).trimStart();
  assert.ok(afterAnswer.startsWith("È la spesa contata da ESSPROS (le statistiche europee sulla protezione sociale)"), afterAnswer.slice(0, 160));
  assert.ok(afterAnswer.includes("Nel bilancio dello Stato ne passa solo una parte."));
});

// La prima schermata secondo il design system (03-page-anatomy, «The first screen») e D38: intestazione,
// occhiello, domanda, frase, il commutatore della pagina sotto la frase, poi la domanda e la cifra della
// prima scheda; del grafico basta che si veda l'inizio. L'anno si sceglie sul grafico: nessuna fila sopra.
check(
  run,
  "PEN-04",
  "a 390×844 intestazione, occhiello, domanda, frase e cifra della prima scheda sopra la piega, l'inizio del grafico in vista, solo il commutatore della pagina",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 390, height: 844 });
    await scrollToTop(page);
    const fold = 844;
    const box = async (selector: string, what: string): Promise<{ readonly y: number; readonly height: number }> =>
      must(await page.locator(selector).first().boundingBox(), what);
    const header = await box(".site-header", "intestazione");
    const eyebrow = await box("main .section-heading .eyebrow", "occhiello");
    const title = await box("main h1", "domanda");
    const answer = await box("#pensioni-intro-answer", "frase-risposta");
    const opener = await box(VALUE_SWITCH, "commutatore della pagina");
    const spend = await box(SCENE_CARD.spend, "prima scheda");
    const figure = await box("#pensions-playground [data-playground-answer] b", "cifra della prima scheda");
    const chart = must(await sliderOf(card(page, "spend")).boundingBox(), "grafico della spesa");
    assert.ok(header.y + header.height <= fold, "l'intestazione sta nella prima schermata");
    assert.ok(eyebrow.y + eyebrow.height <= title.y + 1, "l'occhiello sta sopra la domanda");
    assert.ok(title.y + title.height <= fold, "la domanda sta nella prima schermata");
    assert.ok(answer.y + answer.height <= fold, `la frase finisce a ${Math.round(answer.y + answer.height)} px`);
    assert.ok(opener.y >= answer.y + answer.height - 1 && opener.y + opener.height <= spend.y + 1, "il commutatore sta fra la frase e la prima scheda");
    assert.ok(figure.y + figure.height <= fold, `la cifra della prima scheda finisce a ${Math.round(figure.y + figure.height)} px, oltre la prima schermata`);
    assert.ok(chart.y >= figure.y + figure.height, `il grafico (${Math.round(chart.y)} px) viene dopo la cifra`);
    assert.ok(chart.y < fold, `il grafico parte a ${Math.round(chart.y)} px, fuori dalla prima schermata`);
    assert.deepEqual(await controlsInFirstScreen(page, VALUE_SWITCH), []);
    assert.deepEqual((await firstScreen(page)).controlsBeforeAnswer, []);
  }
);

check(
  run,
  "PEN-05",
  "tre schede aperte nell'ordine giusto, poi «Altre domande sulle pensioni» chiuso, in fondo «Continua» e le altre domande",
  async ({ open }) => {
    const page = await open("/pensioni");
    const order = await page.evaluate(() => {
      const ids = ["pensions-playground", "pensions-workers", "pensions-funding", "pension-more"];
      const nodes = ids.map(id => document.getElementById(id));
      const tops = nodes.map(node => (node === null ? null : Math.round(node.getBoundingClientRect().top + window.scrollY)));
      const more = nodes[3] ?? null;
      // «Continua» sta nel blocco «Dove andare adesso» dopo le schede (.related-questions).
      const keep = document.querySelector(".related-questions .next-chapter a[href='/debito-pubblico']");
      const related = document.querySelector(".related-questions");
      return {
        tops,
        moreOpen: more instanceof HTMLDetailsElement ? more.open : null,
        inside: more === null ? [] : [...more.querySelectorAll("article.analysis-playground")].map(article => article.id),
        keepAfter: keep !== null && more !== null && (more.compareDocumentPosition(keep) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
        keepText: keep?.textContent.trim().slice(0, 9) ?? "",
        relatedAfter: related !== null && more !== null && (more.compareDocumentPosition(related) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      };
    });
    const tops = order.tops.map(top => must(top, "scheda della pagina"));
    assert.deepEqual(
      tops,
      [...tops].sort((a, b) => a - b),
      "l'ordine delle schede"
    );
    assert.equal(order.moreOpen, false, "«Altre domande sulle pensioni» parte chiuso");
    assert.deepEqual(order.inside, ["pension-budget", "pensions-retirement"], "le schede dentro «Altre domande»");
    assert.equal(await page.locator("#pensions-pensioners").count(), 0, "la scheda dei beneficiari è stata tolta (D38)");
    assert.equal(await readText(page.locator("#pensions-playground h2")), "Quanto spendiamo per le pensioni?");
    assert.equal(await readText(page.locator("#pensions-workers h2")), "Quante persone lavorano per ogni pensionato?");
    assert.equal(await readText(page.locator("#pensions-funding h2")), "Da dove arrivano i soldi della protezione sociale?");
    assert.equal(await readText(page.locator("#pension-more > summary")), "Altre domande sulle pensioni");
    assert.equal(await allText(page.locator("#pension-budget h2")), "Quanto stanzia il bilancio dello Stato per le pensioni?");
    assert.equal(await allText(page.locator("#pensions-retirement h2")), "Quante persone si avvicinano alla pensione?");
    assert.equal(order.keepAfter, true, "«Continua» sta in fondo");
    assert.equal(order.keepText, "Continua:");
    assert.equal(order.relatedAfter, true, "le altre domande del gruppo stanno in fondo");
  }
);

check(
  run,
  "PEN-06",
  "da 992 px ogni scheda è una colonna sola, con il grafico largo quanto la scheda e risposta, didascalia, dettagli, cifre e piede sul bordo sinistro del grafico",
  async ({ open }) => {
    for (const width of [992, 1280, 1440]) {
      const page = await open("/pensioni", { width, height: 900 });
      await page.evaluate(() => {
        for (const details of document.querySelectorAll("main details.card-details")) if (details instanceof HTMLDetailsElement) details.open = true;
      });
      await settle(page);
      const layout = await page.evaluate(() =>
        [...document.querySelectorAll("article.analysis-playground")]
          .filter(article => article.checkVisibility())
          .map(article => {
            // Il bordo del contenuto: didascalia e sommario sono larghi quanto la scheda e
            // rientrano col padding, come la testa (il segno del sommario sta nel rientro).
            const left = (selector: string): number | null => {
              const node = article.querySelector(selector);
              if (node === null) return null;
              return Math.round(node.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(node).paddingLeft));
            };
            const head = article.querySelector(".playground-head")?.getBoundingClientRect();
            const stage = article.querySelector(".playground-stage")?.getBoundingClientRect();
            return {
              id: article.id,
              stacked: head !== undefined && stage !== undefined && stage.top >= head.bottom - 1,
              width: Math.round(article.querySelector(".stage-echart, .bar-rows")?.getBoundingClientRect().width ?? 0),
              card: Math.round(article.getBoundingClientRect().width),
              chart: left(".stage-echart, .bar-rows"),
              answer: left("[data-playground-answer]"),
              caption: left(".card-caption"),
              details: left(".card-details > summary"),
              readout: left(".playground-readout > div"),
              foot: left(".playground-foot > *")
            };
          })
      );
      assert.equal(layout.length, 3, `schede visibili a ${width} px: ${layout.map(item => item.id).join(", ")}`);
      for (const item of layout) {
        assert.ok(item.stacked, `${item.id} a ${width} px: il grafico sta accanto alla testa, non sotto`);
        const chart = must(item.chart, `grafico di ${item.id}`);
        // Il grafico riempie la scheda meno i 24px di rientro per lato: niente fascia vuota a destra.
        assert.ok(item.width >= item.card - 48 - 2, `${item.id} a ${width} px: il grafico è largo ${item.width} px in una scheda da ${item.card}`);
        for (const [name, edge] of [
          ["risposta", item.answer],
          ["didascalia", item.caption],
          ["dettagli", item.details],
          ["cifre di contorno", item.readout],
          ["piede", item.foot]
        ] as const) {
          assert.ok(edge !== null && Math.abs(edge - chart) <= 2, `${item.id} a ${width} px: ${name} parte a ${String(edge)} px, il grafico a ${chart} px`);
        }
      }
    }
  }
);

check(
  run,
  "PEN-07",
  "scheda della spesa: scegliere un anno da «Tutti gli anni» o dal grafico porta cifra e grafico a quell'anno, con frecce e tasti Home e Fine",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "spend");
    const row = must(
      pensions.expenditure.find(item => item.year === 2022),
      "spesa 2022"
    );
    await pickYearFromMenu(scene, 2022);
    assert.equal(await answerYear(scene), 2022);
    assert.equal(await scene.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2022");
    // La cifra grande è la variazione dal primo anno; la spesa dell'anno scelto sta fra le cifre dei dettagli.
    const firstYear = must(pensions.expenditure[0], "primo anno").year;
    assert.ok((await readText(scene.locator("[data-playground-answer]"))).includes(`Dal ${firstYear} al 2022`));
    assert.ok((await readText(scene.locator(".playground-readout").first())).includes(billions(row.total)));
    assert.ok((await sliderOf(scene).getAttribute("aria-valuetext"))?.startsWith("2022: "));
    assert.ok(new URL(page.url()).searchParams.get("anno") === "2022", "la scelta del lettore va nell'indirizzo");
    const slider = sliderOf(scene);
    await slider.focus();
    await slider.press("ArrowLeft");
    assert.equal(await slider.getAttribute("aria-valuenow"), "2021");
    await slider.press("Home");
    assert.equal(await slider.getAttribute("aria-valuenow"), String(must(pensions.expenditure[0], "primo anno").year));
    await slider.press("End");
    assert.equal(await slider.getAttribute("aria-valuenow"), String(LATEST_SPEND.year));
    assert.ok((await readText(scene.locator("[data-playground-answer]"))).includes(`Dal ${firstYear} al ${LATEST_SPEND.year}`));
    assert.ok((await readText(scene.locator(".playground-readout").first())).includes(billions(LATEST_SPEND.total)));
  }
);

check(
  run,
  "PEN-08",
  "scheda della spesa: «Rivalutato a oggi» rivaluta, mette il pubblicato nei dettagli, tratteggia gli anni scoperti e rifiuta il confronto 1995-2023",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "spend");
    assert.equal(await dashedLines(scene), 0, "senza rivalutazione nessun tratteggio");
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(await euroSwitchChecked(valueSwitch(page)), "true");
    assert.equal(new URL(page.url()).searchParams.get("euro"), "oggi");
    const answer = await readText(scene.locator("[data-playground-answer]"));
    assert.ok(answer.includes("euro rivalutati a oggi"), answer);
    // D27: la cifra pubblicata ha un posto solo, fra le cifre di contorno nei dettagli.
    await openDetails(scene);
    const readout = await readText(scene.locator(".playground-readout"));
    assert.ok(readout.includes(`Come pubblicato: ${billions(LATEST_SPEND.total)}`), `nei dettagli, la cifra pubblicata: ${readout}`);
    assert.ok((await dashedLines(scene)) > 0, "gli anni senza indice ISTAT sono tratteggiati");
    assert.ok((await readText(scene.locator(".timeline-price-coverage"))).startsWith("Gli anni senza indice ISTAT dei prezzi restano in euro come pubblicati"));
    const refused = await compareYears(scene, 1995, 2023);
    assert.ok(refused.includes("1995 → 2023") && refused.includes("fra due basi diverse la differenza non si calcola"), refused);
    // D36: il rifiuto rimanda alla voce «Come pubblicato» del commutatore.
    assert.ok(refused.includes("oppure torna a «Come pubblicato»"), refused);
    const second = await compareYears(scene, 2005, 2023);
    assert.ok(second.includes("Valori già rivalutati a euro"), `fra due anni coperti il confronto si calcola: ${second}`);
    await toggleEuroSwitch(valueSwitch(page));
    await settle(page);
    assert.equal(new URL(page.url()).searchParams.get("euro"), null, "spegnendolo euro esce dall'indirizzo");
    assert.equal(await dashedLines(scene), 0);
  }
);

check(
  run,
  "PEN-09",
  "scheda del finanziamento: una lista di voci con la quota sulla riga, la voce toccata apre i suoi euro nei dettagli, «Tutti gli anni» cambia l'anno",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "funding");
    const latest = must(pensions.receipts.at(-1), "ultimo anno delle entrate");
    const share = (value: number, total: number): string => `${FORMATS.it.one.format((value / total) * 100)}%`;
    const rowFigure = (key: string): Locator => scene.locator(`button.bar-row[data-stage-value="${key}"] .bar-row-figure`);
    assert.ok((await readText(scene.locator(".card-caption"))).includes("Quote: calcolo del portale"), "la didascalia dice che le quote le calcola il portale");
    for (const [key, value] of [
      ["contributions", latest.contributions],
      ["generalGovernment", latest.generalGovernment],
      ["other", latest.other]
    ] as const) {
      // Ogni riga porta «% · €» (876fcb23, categoryListStage).
      assert.equal(await readText(rowFigure(key)), `${share(value, latest.total)} · ${billions(value)}`, `quota ed euro di ${key} sulla sua riga`);
    }
    // La risposta è detta in parole sulle quote; gli euro stanno nei dettagli (spec D38, /pensioni).
    assert.equal(await readText(scene.locator("[data-playground-answer] b")), "Metà dai contributi, metà dalle tasse di tutti");
    assert.ok(!(await readText(scene.locator(".playground-head"))).includes("mld €"), "nessun importo in euro nella testa della scheda");
    const voce = scene.locator('button.bar-row[data-stage-value="generalGovernment"]');
    await voce.click();
    await settle(page);
    assert.equal(await voce.getAttribute("aria-pressed"), "true");
    assert.equal(await scene.locator('button.bar-row[data-stage-value="contributions"]').getAttribute("aria-pressed"), "false");
    assert.equal(new URL(page.url()).searchParams.get("voce"), "generalGovernment");
    assert.equal(
      await scene.locator("details.card-details").evaluate(node => node instanceof HTMLDetailsElement && node.open),
      true,
      "la voce toccata apre i dettagli"
    );
    const first = await readText(scene.locator(".playground-readout > div").first());
    assert.ok(
      first.startsWith(`Tasse di tutti (fiscalità generale) ${billions(latest.generalGovernment)}`),
      `la voce scelta è la prima dei dettagli: ${first}`
    );
    assert.ok((await readText(scene.locator(".playground-readout"))).includes(`Entrate totali ${billions(latest.total)}`));
    await pickYear(scene, 2022);
    const row = must(
      pensions.receipts.find(item => item.year === 2022),
      "entrate 2022"
    );
    assert.equal(
      await readText(rowFigure("generalGovernment")),
      `${share(row.generalGovernment, row.total)} · ${billions(row.generalGovernment)}`,
      "quota ed euro del 2022 sulla riga"
    );
    assert.ok((await readText(scene.locator(".playground-readout"))).includes(`Entrate totali ${billions(row.total)}`));
    // D30: la scelta del lettore resta anche quando cambia l'anno, nella pagina e nell'indirizzo.
    assert.equal(await voce.getAttribute("aria-pressed"), "true", "cambiando anno la voce scelta resta");
    const chosen = new URL(page.url()).searchParams;
    assert.equal(chosen.get("voce"), "generalGovernment", "cambiando anno la voce resta nell'indirizzo");
    assert.equal(chosen.get("anno"), "2022", "e l'anno scelto si aggiunge");
  }
);

check(run, "PEN-10", "scheda del finanziamento: nessun «qui sopra» o «qui sotto» e la voce è nominata, a 390 e a 1280 px", async ({ open }) => {
  for (const width of [390, 1280]) {
    const page = await open("/pensioni", { width, height: width === 390 ? 844 : 800 });
    const scene = card(page, "funding");
    await scene.locator('button.bar-row[data-stage-value="generalGovernment"]').click();
    await openDetails(scene);
    const text = await allText(scene);
    assert.ok(!/qui (sopra|sotto)/i.test(text), `a ${width} px: ${/.{40}qui (sopra|sotto).{40}/i.exec(text)?.[0] ?? ""}`);
    assert.ok(text.includes("voce “Tasse di tutti”"), `a ${width} px la voce non è nominata`);
  }
});

check(
  run,
  "PEN-11",
  "scheda degli occupati per pensionato a 390 px: titolo, cifra, grafico e didascalia nella stessa schermata, le definizioni nei dettagli",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 390, height: 844 });
    const scene = card(page, "workers");
    await scene.evaluate(node => {
      node.scrollIntoView({ block: "start", behavior: "instant" });
    });
    await settle(page);
    const geometry = await scene.evaluate(node => {
      const base = node.getBoundingClientRect().top;
      const rel = (selector: string): { top: number; bottom: number } | null => {
        const rect = node.querySelector(selector)?.getBoundingClientRect();
        return rect === undefined ? null : { top: Math.round(rect.top - base), bottom: Math.round(rect.bottom - base) };
      };
      return {
        title: rel("h2"),
        answer: rel("[data-playground-answer]"),
        chart: rel(".stage-echart"),
        caption: rel(".card-caption"),
        height: Math.round(node.getBoundingClientRect().height)
      };
    });
    const title = must(geometry.title, "titolo");
    const answer = must(geometry.answer, "risposta");
    const chart = must(geometry.chart, "grafico");
    const caption = must(geometry.caption, "didascalia");
    assert.ok(title.top < 120 && title.bottom <= answer.top && answer.bottom <= chart.top && chart.bottom <= caption.top + 1, JSON.stringify(geometry));
    assert.ok(caption.bottom <= 844, `la didascalia finisce a ${caption.bottom} px dal bordo della scheda: oltre la prima schermata`);
    assert.ok(geometry.height <= LIGHT_CARD_MAX, `la scheda è alta ${geometry.height} px a 390, oltre i ${LIGHT_CARD_MAX} della scheda leggera`);
    assert.ok((await readText(scene.locator(".card-caption"))).includes("Occupati da 15 a 64 anni diviso pensionati"));
    const method = await allText(scene.locator("#pensions-workers-method"));
    assert.ok(
      method.includes("da 15 a 64 anni, in media nell’anno") && method.includes("al 31 dicembre") && method.includes("chi ne riceve due conta una volta"),
      method
    );
  }
);

check(
  run,
  "PEN-12",
  "scheda degli occupati per pensionato: la risposta è «<anno>, occupati per pensionato · <rapporto>», con due decimali, e la didascalia dice calcolo del portale",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "workers");
    const answer = scene.locator("[data-playground-answer]");
    assert.equal(await readText(answer.locator("span")), `${LATEST_RATIO_YEAR}, occupati per pensionato`);
    assert.equal(await readText(answer.locator("b")), FORMATS.it.two.format(ratioIn(LATEST_RATIO_YEAR)));
    assert.ok((await readText(scene.locator(".card-caption"))).startsWith("Occupati da 15 a 64 anni diviso pensionati: calcolo del portale."));
    const english = await open("/pensioni", { lang: "en" });
    assert.equal(await readText(card(english, "workers").locator("[data-playground-answer] b")), FORMATS.en.two.format(ratioIn(LATEST_RATIO_YEAR)));
  }
);

check(run, "PEN-13", "scheda degli occupati per pensionato: un anno senza una serie è un buco e la risposta dice «n.d.» con il motivo", async ({ open }) => {
  const page = await open("/pensioni");
  const scene = card(page, "workers");
  await openDetails(scene);
  await pickYear(scene, LAST_WORKERS_YEAR);
  let answer = await readText(scene.locator("[data-playground-answer]"));
  assert.ok(answer.includes("n.d.") && answer.includes(`Per il ${LAST_WORKERS_YEAR} il rapporto non si calcola: manca il dato dei pensionati`), answer);
  assert.ok((await readText(scene.locator(".playground-readout"))).includes(`Eurostat non ha ancora pubblicato i pensionati del ${LAST_WORKERS_YEAR}`));
  assert.equal(await sliderOf(scene).getAttribute("aria-valuetext"), `${LAST_WORKERS_YEAR}: dato non disponibile`);
  await pickYear(scene, FIRST_WORKERS_YEAR);
  answer = await readText(scene.locator("[data-playground-answer]"));
  assert.ok(answer.includes("n.d.") && answer.includes(`Per il ${FIRST_WORKERS_YEAR} il rapporto non si calcola: manca il dato degli occupati`), answer);
  assert.ok(
    (await readText(scene.locator(".playground-readout"))).includes(`la serie Eurostat degli occupati da 15 a 64 anni parte dal ${FIRST_EMPLOYED_YEAR}`)
  );
  assert.equal(await sliderOf(scene).getAttribute("aria-valuetext"), `${FIRST_WORKERS_YEAR}: dato non disponibile`);
  const readout = await readText(scene.locator(".playground-readout"));
  assert.ok(readout.includes("n.d."), readout);
  assert.ok(LATEST_PENSIONERS_YEAR < LAST_WORKERS_YEAR && FIRST_EMPLOYED_YEAR > FIRST_WORKERS_YEAR, "lo snapshot ha ancora i due buchi");
});

check(
  run,
  "PEN-14",
  "scheda degli occupati per pensionato: occupati e pensionati in milioni nei dettagli, il limite nella didascalia, i limiti dei due conteggi nel metodo",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "workers");
    const row = must(
      WORKERS.find(item => item.year === LATEST_RATIO_YEAR),
      "ultimo anno"
    );
    assert.equal(
      await scene.locator("details.card-details").evaluate(node => node instanceof HTMLDetailsElement && node.open),
      false,
      "«Dettagli, metodo e fonte» parte chiuso"
    );
    // La didascalia dice chi ha fatto il calcolo e spiega il tratteggio dove si vede (876fcb23); il
    // limite («non dice quanto paga ciascun occupato») è nei dettagli, o nella didascalia se non c'è tratteggio.
    const caption = await readText(scene.locator(".card-caption"));
    assert.ok(caption.includes("calcolo del portale"), `chi ha fatto il calcolo: ${caption}`);
    assert.ok(/Tratteggio: cambio di serie Eurostat nel \d{4}|Non dice quanto paga ciascun occupato/.test(caption), `tratteggio o limite: ${caption}`);
    await openDetails(scene);
    assert.ok((await allText(scene)).includes("non dice quanto paga ciascun occupato"), "il limite sta nei dettagli");
    const readout = await readText(scene.locator(".playground-readout"));
    assert.ok(readout.includes(`Occupati ${FORMATS.it.one.format(must(row.employed, "occupati") / 1e6)} milioni`), readout);
    assert.ok(readout.includes(`Pensionati ${FORMATS.it.one.format(must(row.pensioners, "pensionati") / 1e6)} milioni`), readout);
    const method = await allText(scene.locator("#pensions-workers-method"));
    for (const phrase of [
      "Le due serie vengono da due rilevazioni diverse",
      "Chi lavora e riceve già una pensione è in tutti e due i conteggi",
      "gli occupati con più di 64 anni non sono contati",
      "Eurostat segnala un’interruzione di serie negli occupati nel 2018"
    ]) {
      assert.ok(method.includes(phrase), `il metodo non dice «${phrase}»`);
    }
    assert.ok(
      workersBreaks(
        must(
          WORKERS.find(item => item.year === 2018),
          "2018"
        )
      ).includes("employed"),
      "lo snapshot segnala la rottura 2018 negli occupati"
    );
  }
);

check(
  run,
  "PEN-15",
  "scheda degli occupati per pensionato: sul 2018 la linea è tratteggiata e il suggerimento dice l'interruzione di serie",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 1280, height: 800 });
    const scene = card(page, "workers");
    assert.ok((await dashedLines(scene)) > 0, "il segno tratteggiato dell'interruzione c'è");
    const tip = await hoverYear(scene, 2018);
    assert.ok(tip.includes("2018:") && tip.includes("interruzione di serie negli occupati, segnalata da Eurostat"), tip);
  }
);

check(
  run,
  "PEN-16",
  "scheda degli occupati per pensionato: confrontare il 2009 col 2024 dà la differenza in occupati per pensionato e la variazione percentuale",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "workers");
    const start = ratioIn(2009);
    const end = ratioIn(2024);
    const panel = await compareYears(scene, 2009, 2024);
    assert.ok(panel.startsWith("2009 → 2024"), panel);
    assert.ok(panel.includes(`+${FORMATS.it.two.format(end - start)} occupati per ogni pensionato`), panel);
    assert.ok(panel.includes(`+${FORMATS.it.one.format((end / start - 1) * 100)}%`), panel);
    assert.ok(!panel.includes("inflazione"), "il rapporto non è in euro: niente rivalutazione");
  }
);

check(run, "PEN-17", "?scene=workers&anno=2015 scorre alla scheda degli occupati per pensionato, sul 2015", async ({ open }) => {
  const page = await open("/pensioni?scene=workers&anno=2015", { width: 1280, height: 800 });
  await page.waitForFunction(() => {
    const node = document.getElementById("pensions-workers");
    return node !== null && Math.abs(node.getBoundingClientRect().top) < 200;
  });
  await settle(page);
  const scene = card(page, "workers");
  assert.equal(await sliderOf(scene).getAttribute("aria-valuenow"), "2015");
  assert.equal(await answerYear(scene), 2015);
  const top = await scene.evaluate(node => node.getBoundingClientRect().top);
  assert.ok(top >= -2 && top < 200, `la scheda sta a ${Math.round(top)} px dal bordo della finestra`);
});

// D38 ha tolto la scheda dei beneficiari: la sua nota sul 2017-2019 sta ora nei dettagli della spesa.
check(
  run,
  "PEN-18",
  "dettagli della spesa: la riga sul 2017-2019 dice calo e crescita con «calcolo del portale» e che Eurostat non spiega il motivo",
  async ({ open }) => {
    const page = await open("/pensioni");
    const from = must(
      pensions.beneficiaries.find(item => item.year === 2017),
      "2017"
    );
    const to = must(
      pensions.beneficiaries.find(item => item.year === 2019),
      "2019"
    );
    const flagged = pensions.beneficiaries.some(
      item => item.year > 2017 && item.year <= 2019 && Object.values(item.flags ?? {}).some(flag => flag.includes("b"))
    );
    const round = (value: number): string => `${FORMATS.it.whole.format(Math.round(value / 1000))} mila`;
    const method = await allText(page.locator("#pensions-playground-method"));
    const movement = `Fra il 2017 e il 2019 i beneficiari di pensioni di vecchiaia calano di ${round(from.oldAge - to.oldAge)} e quelli di invalidità crescono di ${round(to.disability - from.disability)} (calcolo del portale sui dati Eurostat).`;
    const reason = flagged
      ? "Eurostat segnala un’interruzione di serie in quegli anni."
      : "Eurostat non segnala un’interruzione di serie in quegli anni e non ne spiega il motivo.";
    assert.ok(method.includes(`${movement} ${reason}`), method);
  }
);

check(
  run,
  "PEN-19",
  "«Quanto stanzia il bilancio dello Stato per le pensioni?» si disegna all'apertura: missione stanziata, euro/quota, «Tutti gli anni», testo di confine",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 1280, height: 800 });
    await openMoreQuestions(page);
    await page.waitForFunction(() => (document.querySelector("#pension-chart svg path")?.getBoundingClientRect().width ?? 0) > 100);
    await settle(page);
    const budget = page.locator("#pension-budget");
    assert.ok((await readText(budget.locator("#pension-value"))).includes("stanziato nel bilancio dello Stato"));
    assert.ok((await budget.locator("#pension-chart svg path").count()) > 0, "il grafico si disegna all'apertura");
    assert.ok(((await budget.locator("#pension-chart").boundingBox())?.width ?? 0) > 200, "il grafico non è largo zero");
    assert.deepEqual(await budget.locator("#pension-units button").allInnerTexts(), ["In euro", "In % delle spese finali"]);
    // D38: il commutatore degli euro è uno per pagina, nell'apertura; la scheda non ne ha uno suo.
    assert.equal(await budget.locator(".euro-switch, [data-value-mode]").count(), 0, "nessun commutatore degli euro nella scheda");
    const caption = await readText(budget.locator(".card-caption"));
    assert.ok(caption.includes("spesa che il bilancio autorizza, non spesa pagata"), caption);
    await openDetails(budget);
    assert.equal(await budget.locator("[data-all-years]").count(), 1, "«Tutti gli anni» nei dettagli");
    const story = await readText(budget.locator("#pension-story"));
    assert.ok(
      story.includes("Questo grafico misura solo la voce “Politiche previdenziali” del bilancio dello Stato, non il costo dell’intero sistema pensionistico"),
      story
    );
    await budget.locator('#pension-units button[data-unit="share"]').click();
    await settle(page);
    assert.ok((await readText(budget.locator("#pension-value"))).includes("delle spese finali autorizzate"));
  }
);

check(
  run,
  "PEN-20",
  "«Quante persone si avvicinano alla pensione?»: cambiare l'età cambia la serie, gli anni dopo l'ultimo osservato sono previsione Eurostat e la linea lo segna",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 1280, height: 800 });
    await openMoreQuestions(page);
    await page.waitForFunction(() => document.querySelectorAll("#pensions-retirement .stage-echart svg path").length > 0);
    await settle(page);
    const scene = card(page, "retirement");
    const age = scene.locator('select[data-control="age"]');
    assert.equal(await age.inputValue(), "67");
    assert.deepEqual(await age.locator("option").allInnerTexts(), ["65 anni", "66 anni", "67 anni"]);
    const lastObserved = pensions.coverage.cohortLatestObservedYear;
    const cohort = (year: number, which: "age65" | "age66" | "age67"): number =>
      must(
        must(
          pensions.cohorts.find(item => item.year === year),
          `coorte ${year}`
        )[which],
        `coorte ${year} ${which}`
      );
    const seen: string[] = [];
    for (const years of ["65", "66", "67"] as const) {
      await age.selectOption(years);
      await settle(page);
      await pickYear(scene, lastObserved + 5);
      const text = await sliderOf(scene).getAttribute("aria-valuetext");
      assert.equal(text, `${lastObserved + 5}: ${FORMATS.it.whole.format(cohort(lastObserved + 5, `age${years}`))}`);
      seen.push(must(text, "aria-valuetext"));
    }
    assert.equal(new Set(seen).size, 3, "ogni età ha la sua serie");
    assert.ok(
      (await readText(scene.locator("[data-playground-answer]"))).includes("previsione Eurostat, scenario base"),
      "la risposta sull'anno di previsione dice previsione"
    );
    assert.ok((await readText(scene.locator(".card-caption"))).includes(`dopo il ${lastObserved} è una previsione`));
    await openDetails(scene);
    const readout = await readText(scene.locator(".playground-readout"));
    assert.ok(readout.includes(`Ultimo anno osservato ${lastObserved} da qui in poi: previsione, non dato rilevato`), readout);
    assert.ok((await dashedLines(scene)) > 0, "una linea tratteggiata segna dove comincia la previsione");
    const tip = await hoverYear(scene, lastObserved + 1);
    assert.ok(tip.includes("da qui in poi previsione Eurostat"), tip);
  }
);

check(run, "PEN-21", "?scene=retirement&eta=65&anno=2030 apre «Altre domande sulle pensioni» sulle previsioni dei 65 anni e sul 2030", async ({ open }) => {
  const page = await open("/pensioni?scene=retirement&eta=65&anno=2030", { width: 1280, height: 800 });
  await page.waitForFunction(() => document.querySelector("#pension-more")?.hasAttribute("open") === true);
  await page.waitForFunction(() => document.querySelectorAll("#pensions-retirement .stage-echart svg path").length > 0);
  await settle(page);
  const scene = card(page, "retirement");
  assert.equal(await scene.locator('select[data-control="age"]').inputValue(), "65");
  assert.equal(await sliderOf(scene).getAttribute("aria-valuenow"), "2030");
  assert.equal(
    await sliderOf(scene).getAttribute("aria-valuetext"),
    `2030: ${FORMATS.it.whole.format(
      must(
        pensions.cohorts.find(item => item.year === 2030),
        "2030"
      ).age65
    )}`
  );
  await page.waitForFunction(() => Math.abs(document.getElementById("pensions-retirement")?.getBoundingClientRect().top ?? 9999) < 200);
});

check(
  run,
  "PEN-22",
  "?scene=funding&anno=2015&voce=generalGovernment apre la scheda del finanziamento sul 2015 con la fiscalità generale scelta",
  async ({ open }) => {
    const page = await open("/pensioni?scene=funding&anno=2015&voce=generalGovernment", { width: 1280, height: 800 });
    const scene = card(page, "funding");
    const row = must(
      pensions.receipts.find(item => item.year === 2015),
      "entrate 2015"
    );
    assert.equal(await answerYear(scene), 2015);
    assert.equal(await scene.locator('button.bar-row[data-stage-value="generalGovernment"]').getAttribute("aria-pressed"), "true");
    assert.equal(
      await readText(scene.locator('button.bar-row[data-stage-value="generalGovernment"] .bar-row-figure')),
      `${FORMATS.it.one.format((row.generalGovernment / row.total) * 100)}% · ${billions(row.generalGovernment)}`
    );
    assert.equal(await scene.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2015");
    await page.waitForFunction(() => Math.abs(document.getElementById("pensions-funding")?.getBoundingClientRect().top ?? 9999) < 200);
    await openDetails(scene);
    assert.ok((await readText(scene.locator(".playground-readout"))).includes(`Entrate totali ${billions(row.total)}`));
  }
);

check(run, "PEN-23", "?euro=oggi&scene=spend&anno=2010&da…&a… apre la spesa in euro di oggi sul 2010 con il confronto 2008-2023, in cima", async ({ open }) => {
  const page = await open("/pensioni?euro=oggi&scene=spend&anno=2010&da.pensioni.spend=2008&a.pensioni.spend=2023", { width: 1280, height: 800 });
  const scene = card(page, "spend");
  assert.equal(await euroSwitchChecked(valueSwitch(page)), "true");
  assert.equal(await sliderOf(scene).getAttribute("aria-valuenow"), "2010");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "la prima scheda lascia la pagina in cima");
  // Il pannello del confronto sta nei dettagli (D38): aprendoli c'è, già sul 2008 → 2023.
  await openDetails(scene);
  const panel = scene.locator(".timeline-compare");
  assert.equal(await panel.isVisible(), true, "il pannello del confronto è aperto");
  const text = await readText(panel);
  assert.ok(text.startsWith("2008 → 2023") && text.includes("Valori già rivalutati a euro"), text);
  assert.equal(await scene.locator("[data-compare-from]").inputValue(), "2008");
  assert.equal(await scene.locator("[data-compare-to]").inputValue(), "2023");
});

check(run, "PEN-24", "«Condividi» di ogni scheda dà un indirizzo che riapre la stessa scheda sullo stesso anno", async ({ open }) => {
  for (const scene of SCENES) {
    const page = await open("/pensioni", { width: 1280, height: 800, share: "clipboard" });
    if (scene === "retirement") {
      await openMoreQuestions(page);
      await page.waitForFunction(() => document.querySelectorAll("#pensions-retirement .stage-echart svg path").length > 0);
    }
    const target = card(page, scene);
    await pickYear(target, scene === "retirement" ? pensions.coverage.cohortLatestObservedYear - 3 : 2022);
    const chosen = await answerYear(target);
    const shared = await shareCard(target);
    assert.equal(shared.searchParams.get("scene"), scene, shared.href);
    assert.equal(shared.searchParams.get("anno"), String(chosen), shared.href);
    assert.equal(await readText(target.locator(".playground-share")), "Link copiato");
    const reopened = await open(`${shared.pathname}${shared.search}`, { width: 1280, height: 800 });
    await reopened.waitForFunction(
      expected =>
        [...(document.querySelector(`${expected.id} [data-playground-answer] span`)?.textContent ?? "").matchAll(/\d{4}/g)].at(-1)?.[0] ===
        String(expected.chosen),
      { id: SCENE_CARD[scene], chosen }
    );
    assert.equal(await answerYear(card(reopened, scene)), chosen, `la scheda ${scene} riaperta dal link`);
  }
});

check(run, "PEN-24", "«Condividi» sulla spesa porta anche euro di oggi e confronto, e la pagina nuova li riapre", async ({ open }) => {
  const page = await open("/pensioni", { width: 1280, height: 800, share: "clipboard" });
  const scene = card(page, "spend");
  await toggleEuroSwitch(valueSwitch(page));
  await settle(page);
  await pickYear(scene, 2021);
  await compareYears(scene, 2008, 2023);
  const shared = await shareCard(scene);
  assert.equal(shared.searchParams.get("euro"), "oggi");
  assert.equal(shared.searchParams.get("anno"), "2021");
  assert.equal(shared.searchParams.get("da.pensioni.spend"), "2008");
  assert.equal(shared.searchParams.get("a.pensioni.spend"), "2023");
  const reopened = await open(`${shared.pathname}${shared.search}`, { width: 1280, height: 800 });
  const again = card(reopened, "spend");
  assert.equal(await euroSwitchChecked(valueSwitch(reopened)), "true");
  assert.equal(await sliderOf(again).getAttribute("aria-valuenow"), "2021");
  assert.ok((await allText(again.locator(".timeline-compare"))).startsWith("2008 → 2023"));
});

// D38: il commutatore «Come pubblicato / Rivalutato a oggi» appare una volta per pagina, nell'apertura.
check(
  run,
  "PEN-25",
  "nessuna scheda ha un commutatore «Come pubblicato / Rivalutato a oggi»: ce n'è uno solo, nell'apertura della pagina",
  async ({ open }) => {
    const page = await open("/pensioni");
    await openMoreQuestions(page);
    assert.equal(await page.locator("main article :is(.euro-switch, [data-value-mode], [data-euro-mode])").count(), 0, "un commutatore dentro una scheda");
    assert.equal(await page.locator(`main ${VALUE_SWITCH}`).count(), 1, "il commutatore della pagina");
    assert.equal(await page.locator(`main .section-heading ${VALUE_SWITCH}`).count(), 1, "il commutatore sta nell'apertura");
  }
);

check(run, "PEN-26", "niente mazzo di schede, fila di ancore sotto la prima scheda né occhiello «Analisi interattiva»", async ({ open }) => {
  const page = await open("/pensioni");
  const text = await allText(page.locator("main"));
  assert.ok(!text.includes("Analisi interattiva"), "occhiello «Analisi interattiva»");
  assert.equal(
    await page.locator("main .playground-deck, main [data-pension-scene-id], main .scene-tabs, main [role='tablist']").count(),
    0,
    "mazzo di schede da scegliere"
  );
  const anchors = await page.evaluate(() => {
    const first = document.getElementById("pensions-playground");
    const next = first?.nextElementSibling;
    return next === null || next === undefined ? [] : [...next.querySelectorAll("a[href^='#']")].map(link => link.getAttribute("href"));
  });
  assert.deepEqual(anchors, [], "fila di ancore sotto la prima scheda");
});

check(run, "PEN-27", "nessuna spiegazione del calo 2017-2019 oltre a quella che la fonte non dà", async ({ open }) => {
  const page = await open("/pensioni");
  const note = await allText(page.locator("#pensions-playground-method"));
  assert.ok(
    note.includes("non ne spiega il motivo") || note.includes("Eurostat segnala un’interruzione di serie in quegli anni"),
    "la nota dice che il motivo non è dato"
  );
  // «la parte dovuta ai prezzi» (MIO_NAC, 876fcb23 e seguenti) spiega la parte dell'aumento che viene dai
  // prezzi, non una causa del calo: resta fuori dalla ricerca.
  const text = await allText(page.locator("main"));
  assert.ok(
    !/riforma|Fornero|Quota 100|pensionamenti anticipati|a causa d|dovut[oai] a(?!i prezzi)|per effetto d/i.test(text),
    `una causa inventata: ${/.{30}(riforma|Fornero|Quota 100|pensionamenti anticipati|a causa d|dovut[oai] a(?!i prezzi)|per effetto d).{30}/i.exec(text)?.[0] ?? ""}`
  );
});

check(run, "PEN-28", "il rapporto occupati/pensionati ha sempre due decimali, il 2025 è un buco e la linea non va nel futuro", async ({ open }) => {
  const page = await open("/pensioni");
  const scene = card(page, "workers");
  // Ogni rapporto scritto: la cifra della risposta, il grafico per chi usa un lettore di schermo e la tabella.
  const figures = [
    await readText(scene.locator("[data-playground-answer] b")),
    ...[...must(await sliderOf(scene).getAttribute("aria-valuetext"), "aria-valuetext").matchAll(/(\d+(?:,\d+)?) occupati per ogni pensionato/g)].map(match =>
      must(match[1], "cifra del rapporto")
    ),
    ...(await scene.locator(".card-table tbody td").allTextContents()).map(norm).filter(cell => cell !== "n.d.")
  ];
  assert.ok(figures.length > 3, figures.join(" | "));
  for (const figure of figures) assert.match(figure, /^\d+,\d{2}$/, `il rapporto «${figure}» non ha due decimali`);
  assert.ok(
    (await sliderOf(scene).getAttribute("aria-label"))?.includes(`dal ${FIRST_EMPLOYED_YEAR} al ${LATEST_RATIO_YEAR}`),
    "il titolo del grafico dice gli anni calcolati"
  );
  await pickYear(scene, LAST_WORKERS_YEAR);
  assert.equal(
    await sliderOf(scene).getAttribute("aria-valuetext"),
    `${LAST_WORKERS_YEAR}: dato non disponibile`,
    "l'anno oltre l'ultimo calcolato non è stimato"
  );
  const tip = await hoverYear(scene, LAST_WORKERS_YEAR);
  assert.ok(!/\d,\d{2} occupati/.test(tip), `sull’anno senza rapporto il suggerimento non dà una cifra: «${tip}»`);
});

check(run, "PEN-29", "negli anni in cui manca una serie nessuno «0»: cifre e riquadri dicono «n.d.»", async ({ open }) => {
  const page = await open("/pensioni");
  const scene = card(page, "workers");
  await openDetails(scene);
  for (const year of [LAST_WORKERS_YEAR, FIRST_WORKERS_YEAR]) {
    await pickYear(scene, year);
    const answer = scene.locator("[data-playground-answer]");
    const big = await readText(answer.locator("b"));
    assert.equal(big, "n.d.", `${year}: la cifra grande è «${big}»`);
    const readout = await readText(scene.locator(".playground-readout"));
    assert.ok(!/(^|\s)0(\s|$)/.test(readout), `${year}: uno zero nel riquadro: ${readout}`);
    assert.ok(!/\b0,00\b/.test(await allText(scene)), `${year}: un rapporto 0,00`);
    assert.ok((await sliderOf(scene).getAttribute("aria-valuetext"))?.endsWith("dato non disponibile"));
  }
});

// Toccare una voce scrive anche ?scene=funding: è la scheda in cui il lettore ha scelto (D30), non un
// valore di partenza. Anno ed euro, che il lettore non ha toccato, restano fuori.
check(
  run,
  "PEN-30",
  "nell'indirizzo non finiscono i valori di partenza: al caricamento, dopo aver aperto «Altre domande», nel link EN e dopo il cambio tema",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 1280, height: 800 });
    assert.equal(new URL(page.url()).search, "", "al caricamento");
    await openMoreQuestions(page);
    await openDetails(card(page, "spend"));
    assert.equal(new URL(page.url()).search, "", "dopo aver aperto «Altre domande» e i dettagli");
    const link = await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href");
    assert.equal(new URL(must(link, "link EN"), page.url()).search, "", "il link dell'altra lingua non porta niente");
    const scene = card(page, "funding");
    await scene.locator('button.bar-row[data-stage-value="generalGovernment"]').click();
    const chosen = new URL(page.url()).searchParams;
    assert.equal(chosen.get("voce"), "generalGovernment");
    assert.equal(chosen.get("anno"), null, "l'anno non scelto resta fuori");
    assert.equal(chosen.get("euro"), null);
    await page.locator("button[data-theme-toggle]:visible").first().click();
    await settle(page);
    assert.equal(new URL(page.url()).searchParams.get("voce"), "generalGovernment", "il cambio di tema non toglie la scelta");
  }
);

// ─── Governi e periodi (/crescita) ───────────────────────────────────────────────────────────

const GOVERNMENTS: readonly Government[] = comeVa.governments;

// Le serie disegnate in un grafico, lette dall'istanza di ECharts.
interface DrawnSeries {
  readonly id: string;
  readonly data: readonly (number | null)[];
}

function periodText(period: Period, lang: Lang): string {
  return period.quarter === null ? String(period.year) : `${lang === "it" ? "T" : "Q"}${period.quarter} ${period.year}`;
}

function signText(value: number): string {
  return value > 0 ? "+" : value < 0 ? MINUS : "±";
}

// L'articolo segue la pronuncia del numero: «dello 0,9%», «dell'8%», «del 12%»; così «dal/dall'/dallo»
// e «al/all'/allo».
function articleKind(value: number): 0 | 1 | 2 {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return 0;
  return n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) ? 1 : 2;
}

// ─── LAV ─────────────────────────────────────────────────────────────────────────────────────
// /lavoro sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff, «Lavoro»): l'apertura
// con la risposta, poi quattro domande. Le cifre attese si rifanno qui a mano dai tassi Eurostat di
// come-va.json (blocco labour), senza src/site/labour-model.ts, così un errore del modello non si copia
// nel test.

const LAV_PATH = "/lavoro";
const LABOUR = comeVa.labour;

function labourRate(indicator: "employment" | "activity", geo: "IT" | "EU27_2020", sex: "T" | "F" | "M"): readonly (number | null)[] {
  return LABOUR[indicator][geo][sex].values;
}

// L'ultimo trimestre in cui ci sono tutti i tassi che la pagina confronta: occupati per sesso in Italia e
// nell'UE-27, forze di lavoro totali di tutti e due.
const LAV_LAST = ((): number => {
  const lines = [
    ...(["IT", "EU27_2020"] as const).flatMap(geo => (["T", "F", "M"] as const).map(sex => labourRate("employment", geo, sex))),
    labourRate("activity", "IT", "T"),
    labourRate("activity", "EU27_2020", "T")
  ];
  let index = LABOUR.quarters.length - 1;
  while (index >= 0 && lines.some(line => line[index] == null)) index -= 1;
  return index;
})();
const LAV_QUARTER = must(LABOUR.quarters[LAV_LAST], "ultimo trimestre comune del lavoro");

function lavAt(indicator: "employment" | "activity", geo: "IT" | "EU27_2020", sex: "T" | "F" | "M", index: number = LAV_LAST): number {
  return must(labourRate(indicator, geo, sex)[index], `${indicator} ${geo} ${sex} al trimestre ${String(index)}`);
}

const round1 = (value: number): number => Math.round(value * 10) / 10;
const lavPercent = (value: number, lang: Lang = "it"): string => `${FORMATS[lang].one.format(value)}%`;

// L'articolo davanti alla percentuale, come lo dice la frase: «il 63,2%», «l’8,0%», «lo 0,5%».
function lavThe(value: number): string {
  return `${["lo ", "l’", "il "][articleKind(value)] ?? "il "}${lavPercent(value)}`;
}

// La rottura di serie italiana: i trimestri con il flag «b» di Eurostat.
const LAV_BREAKS = Object.entries(LABOUR.employment.IT.T.flags ?? {})
  .filter(([, flag]) => flag.includes("b"))
  .map(([quarter]) => quarter);

check(run, "LAV-01", "l'h1 è «Quante persone lavorano in Italia?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open(LAV_PATH, { theme }));
    assert.equal(italian.h1, "Quante persone lavorano in Italia?");
    const english = await firstScreen(await open(LAV_PATH, { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "LAV-15",
  "la prima frase dà il tasso di occupazione dell'Italia e dell'UE-27 nell'ultimo trimestre comune, scritto per esteso",
  async ({ open }) => {
    const italy = lavAt("employment", "IT", "T");
    const eu = lavAt("employment", "EU27_2020", "T");
    for (const lang of LANGS) {
      const sentence = await readText((await open(LAV_PATH, { lang })).locator("#lavoro-intro-answer"));
      if (lang === "it")
        assert.equal(
          sentence,
          `Nel ${quarterWords(LAV_QUARTER, "it")} in Italia lavorava ${lavThe(italy)} delle persone fra 15 e 64 anni; nell’UE-27 ${lavThe(eu)}.`
        );
      else {
        assert.ok(sentence.startsWith(`In the ${quarterWords(LAV_QUARTER, "en")},`), sentence);
        assert.ok(sentence.includes(lavPercent(italy, "en")) && sentence.includes(lavPercent(eu, "en")), sentence);
      }
    }
  }
);

check(run, "LAV-16", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(LAV_PATH, { width: 390, height: 844 });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Quante persone lavorano in Italia?");
  assert.ok(screen.answerInFirstScreen, "la frase sta nel primo schermo");
  assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
});

check(run, "LAV-17", "in ordine le quattro domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(LAV_PATH, { width: 1280, height: 800 });
  const order = ["#lavoro-intro-answer", "#tasso-occupazione", "#storia", "#donne-uomini", "#chi-non-lavora", ".related-questions"];
  const positions = await page.evaluate(selectors => {
    const nodes = selectors.map(selector => document.querySelector(selector));
    return nodes.map((node, index) => {
      const next = nodes[index + 1];
      if (node === null) return "manca";
      if (next === undefined) return "ultimo";
      if (next === null) return "manca il successivo";
      return node.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING ? "prima" : "dopo";
    });
  }, order);
  assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"], `in ordine: ${order.join(", ")}`);
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), ["Domanda 1 di 4", "Domanda 2 di 4", "Domanda 3 di 4", "Domanda 4 di 4"]);
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
    "È sempre stato così?",
    "Dove si concentra la distanza?",
    "E chi non lavora?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

// Le barre di una lista: larghezza della barra sulla larghezza della riga, in %.
async function barShares(list: Locator): Promise<readonly number[]> {
  return list.locator(".bar-row").evaluateAll(rows =>
    rows.map(row => {
      const bar = row.querySelector(".bar-row-bar");
      const track = row.querySelector(".bar-row-track");
      return bar && track ? (bar.getBoundingClientRect().width / track.getBoundingClientRect().width) * 100 : -1;
    })
  );
}

check(run, "LAV-18", "domanda 1: la cifra è il tasso italiano; Italia e UE-27 su una riga da 0 a 100, distanza in punti percentuali", async ({ open }) => {
  const page = await open(LAV_PATH, { width: 1280, height: 800 });
  const card = page.locator("#tasso-occupazione");
  const italy = lavAt("employment", "IT", "T");
  const eu = lavAt("employment", "EU27_2020", "T");
  assert.equal(await readText(card.locator(".playground-answer b")), lavPercent(italy));
  assert.equal(await readText(card.locator(".playground-answer span")), `Persone fra 15 e 64 anni che lavorano in Italia, ${quarterLabel(LAV_QUARTER)}`);
  const gap = round1(eu - italy);
  assert.equal(
    await readText(card.locator(".playground-answer small")),
    `Nell’UE-27 ${lavThe(eu)}: ${FORMATS.it.one.format(Math.abs(gap))} punti percentuali ${gap > 0 ? "in più" : "in meno"}.`
  );
  assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Italia", "UE-27"]);
  assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm), [lavPercent(italy), lavPercent(eu)]);
  const shares = await barShares(card.locator(".answer-bars"));
  assert.ok(Math.abs((shares[0] ?? 0) - italy) < 0.5 && Math.abs((shares[1] ?? 0) - eu) < 0.5, `le barre stanno sulla riga da 0 a 100: ${shares.join(", ")}`);
});

// Le serie disegnate in un grafico della pagina, lette dall'istanza di ECharts.
async function chartSeries(page: Page, id: string): Promise<readonly DrawnSeries[]> {
  await page.locator(`#${id} svg`).waitFor();
  return page.evaluate(nodeId => {
    const node = document.getElementById(nodeId);
    const library: unknown = Reflect.get(window, "echarts");
    if (node === null || typeof library !== "object" || library === null || !("getInstanceByDom" in library) || typeof library.getInstanceByDom !== "function")
      return [];
    const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
    if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return [];
    const option: unknown = Reflect.apply(instance.getOption, instance, []);
    const series: unknown = typeof option === "object" && option !== null && "series" in option ? option.series : null;
    if (!Array.isArray(series)) return [];
    return series.map((item: unknown) => {
      const seriesId = typeof item === "object" && item !== null && "id" in item ? String(item.id) : "";
      const raw: unknown = typeof item === "object" && item !== null && "data" in item ? item.data : [];
      return { id: seriesId, data: Array.isArray(raw) ? raw.map((value: unknown) => (typeof value === "number" ? value : null)) : [] };
    });
  }, id);
}

// Il minimo e il massimo dell'asse dei valori di un grafico.
async function valueAxisRange(page: Page, id: string): Promise<readonly [number, number]> {
  return page.evaluate(nodeId => {
    const node = document.getElementById(nodeId);
    const library: unknown = Reflect.get(window, "echarts");
    if (node === null || typeof library !== "object" || library === null || !("getInstanceByDom" in library) || typeof library.getInstanceByDom !== "function")
      return [NaN, NaN] as const;
    const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
    if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return [NaN, NaN] as const;
    const option: unknown = Reflect.apply(instance.getOption, instance, []);
    const axes: unknown = typeof option === "object" && option !== null && "yAxis" in option ? option.yAxis : null;
    const axis: unknown = Array.isArray(axes) ? axes[0] : null;
    const read = (key: string): number => (typeof axis === "object" && axis !== null && key in axis ? Number(Reflect.get(axis, key)) : NaN);
    return [read("min"), read("max")] as const;
  }, id);
}

check(
  run,
  "LAV-19",
  "domanda 2: la variazione è in punti; la linea italiana si interrompe alla rottura di serie e il punto resta; la tabella ha tutti i trimestri",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 1280, height: 800 });
    const card = page.locator("#storia");
    const italy = labourRate("employment", "IT", "T");
    let first = 0;
    while (first < LABOUR.quarters.length && (italy[first] == null || labourRate("employment", "EU27_2020", "T")[first] == null)) first += 1;
    const change = round1(lavAt("employment", "IT", "T") - lavAt("employment", "IT", "T", first));
    assert.equal(await readText(card.locator(".playground-answer b")), `${signText(change)}${FORMATS.it.one.format(Math.abs(change))} punti`);
    assert.doesNotMatch(await readText(card.locator(".playground-answer")), /\d%\s*in più/, "la variazione di un tasso non è detta in percentuale");
    // Il grafico: l'Italia in tratti separati dalla rottura, l'UE-27 intera.
    const lines = await chartSeries(page, "labour-total-chart");
    const italyParts = lines.filter(line => line.id.startsWith("IT-T-"));
    assert.equal(italyParts.length, LAV_BREAKS.length + 1, "un tratto in più per ogni rottura di serie");
    for (const quarter of LAV_BREAKS) {
      const at = LABOUR.quarters.indexOf(quarter);
      const holding = italyParts.filter(line => line.data[at] != null);
      assert.equal(holding.length, 1, `${quarter}: il valore segnalato resta, in un tratto solo`);
      assert.equal(must(holding[0], "tratto").data[at - 1], null, `${quarter}: il tratto non lo unisce al trimestre prima`);
    }
    assert.equal(lines.filter(line => line.id.startsWith("EU27_2020-T-")).length, 1, "l'UE-27 non ha rotture");
    for (const quarter of LAV_BREAKS)
      assert.match(await readText(card.locator(".card-caption")), new RegExp(quarterLabel(quarter)), "la didascalia dice dove si interrompe");
    // La distanza: UE-27 meno Italia, trimestre per trimestre.
    const gap = (await chartSeries(page, "labour-gap-chart")).flatMap(line => line.data);
    LABOUR.quarters.forEach((_, index) => {
      const expected = round1(lavAt("employment", "EU27_2020", "T", index) - lavAt("employment", "IT", "T", index));
      assert.ok(
        gap.some(value => value !== null && Math.abs(value - expected) < 1e-9),
        `distanza nel trimestre ${String(index)}`
      );
    });
    const rows = card.locator('[data-labour-table="history"] tbody tr');
    assert.equal(await rows.count(), LABOUR.quarters.length, "un trimestre per riga, tutti");
    for (const quarter of LAV_BREAKS) {
      const cells = (
        await rows
          .filter({ hasText: quarterLabel(quarter) })
          .first()
          .locator("th, td")
          .allTextContents()
      ).map(norm);
      assert.equal(
        cells[1],
        `${FORMATS.it.one.format(lavAt("employment", "IT", "T", LABOUR.quarters.indexOf(quarter)))} (b)`,
        "il valore segnalato porta il suo flag"
      );
    }
  }
);

check(
  run,
  "LAV-20",
  "domanda 3: donne e uomini, ognuno con il proprio dato UE-27 nello stesso trimestre; i due grafici sulla stessa scala",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 1280, height: 800 });
    const card = page.locator("#donne-uomini");
    const women = round1(lavAt("employment", "IT", "F") - lavAt("employment", "EU27_2020", "F"));
    const men = round1(lavAt("employment", "IT", "M") - lavAt("employment", "EU27_2020", "M"));
    assert.equal(await readText(card.locator(".playground-answer b")), `${FORMATS.it.one.format(Math.abs(women))} punti`);
    assert.equal(
      await readText(card.locator(".playground-answer span")),
      `Donne, ${quarterLabel(LAV_QUARTER)}: Italia ${women < 0 ? "sotto" : "sopra"} l’UE-27 di`
    );
    assert.match(
      await readText(card.locator(".playground-answer small")),
      new RegExp(`^Uomini: Italia ${men < 0 ? "sotto" : "sopra"} l’UE-27 di ${FORMATS.it.one.format(Math.abs(men))} punti\\.`)
    );
    assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Donne, Italia", "Donne, UE-27", "Uomini, Italia", "Uomini, UE-27"]);
    assert.deepEqual(
      (await card.locator(".bar-row-figure").allInnerTexts()).map(norm),
      [lavAt("employment", "IT", "F"), lavAt("employment", "EU27_2020", "F"), lavAt("employment", "IT", "M"), lavAt("employment", "EU27_2020", "M")].map(
        value => lavPercent(value)
      )
    );
    await chartSeries(page, "labour-women-chart");
    await chartSeries(page, "labour-men-chart");
    assert.deepEqual(
      await valueAxisRange(page, "labour-women-chart"),
      await valueAxisRange(page, "labour-men-chart"),
      "la stessa altezza vuol dire lo stesso tasso"
    );
  }
);

check(
  run,
  "LAV-21",
  "domanda 4: occupate, in cerca e inattive su 100 persone sommano a 100; il limite sul tasso di disoccupazione si legge senza aprire nulla",
  async ({ open }) => {
    const page = await open(LAV_PATH, { width: 390, height: 844 });
    const card = page.locator("#chi-non-lavora");
    const employed = lavAt("employment", "IT", "T");
    const active = lavAt("activity", "IT", "T");
    const looking = round1(active - employed);
    const inactive = round1(100 - active);
    assert.ok(Math.abs(employed + looking + inactive - 100) < 0.05 + 1e-9, "le tre quote fanno 100");
    assert.equal(await readText(card.locator(".playground-answer b")), FORMATS.it.one.format(round1(looking + inactive)));
    assert.deepEqual(
      (await card.locator(".bar-row-figure").allInnerTexts()).map(norm),
      [employed, looking, inactive].map(value => FORMATS.it.one.format(value))
    );
    const shares = await barShares(card.locator(".answer-bars"));
    assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 100) < 1.5, `le tre barre riempiono una riga: ${shares.join(", ")}`);
    const callout = card.locator(".card-callout");
    assert.ok(await callout.isVisible(), "il limite si vede senza aprire i dettagli");
    assert.match(await readText(callout), /non è il tasso di disoccupazione/);
    const table = card.locator('[data-labour-table="groups"] tbody tr');
    assert.equal(await table.count(), 4, "occupate, in cerca, inattive, totale");
    const overflow = await horizontalOverflow(page, { openAllDetails: true });
    assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
  }
);

check(run, "LAV-22", "un link della pagina di prima (?governo=, ?serie=, #come-va-card) porta alla domanda nuova, senza parametri", async ({ open }) => {
  for (const [path, anchor] of [
    ["/lavoro?governo=renzi", "tasso-occupazione"],
    ["/lavoro?serie=inattivi", "chi-non-lavora"],
    ["/lavoro#come-va-card", "tasso-occupazione"]
  ] as const) {
    const page = await open(path, { width: 1280, height: 800 });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${path}: nessun parametro`);
    assert.equal(url.hash, `#${anchor}`, `${path}: l'ancora nuova`);
  }
});

check(run, "LAV-23", "nessuna causa, nessun conteggio in migliaia e nessun tasso di disoccupazione come quota su 100 persone", async ({ open }) => {
  for (const lang of LANGS) {
    const page = await open(LAV_PATH, { lang });
    const text = norm((await page.locator("#lavoro, main .question-thread").allTextContents()).join(" "));
    assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|crisi|because|thanks to|crisis/i);
    assert.doesNotMatch(text, /\d\s?(mila|mln|thousand|million)\b/, "nessun conteggio di persone: la pagina parla di tassi");
    assert.doesNotMatch(text, /governo|government/i, "la risposta non dipende dai governi");
  }
});

// ─── CRE ─────────────────────────────────────────────────────────────────────────────────────
// /crescita sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff, «Crescita»):
// l'apertura con la risposta, poi quattro domande. Le cifre attese si rifanno qui a mano da
// come-va.json, senza src/site/growth-model.ts, così un errore del modello non si copia nel test.

const CRE_PATH = "/crescita";
const GDP_IT = must(comeVa.gdp.series["IT"], "PIL dell'Italia");
const GDP_EU = must(comeVa.gdp.series["EU27_2020"], "PIL dell'UE-27");
const GDP_QUARTERS = comeVa.gdp.quarters;
const COUNTRY_CODES = comeVa.geographies.filter(geo => /^[A-Z]{2}$/.test(geo));
const QUARTER_WORDS: Readonly<Record<Lang, readonly string[]>> = {
  it: ["primo trimestre", "secondo trimestre", "terzo trimestre", "quarto trimestre"],
  en: ["first quarter of", "second quarter of", "third quarter of", "fourth quarter of"]
};

function signedPercent(value: number, lang: Lang = "it"): string {
  return `${signText(value)}${FORMATS[lang].one.format(Math.abs(value))}%`;
}

function quarterLabel(key: string, lang: Lang = "it"): string {
  return periodText(quarterPeriod(key), lang);
}

function quarterWords(key: string, lang: Lang): string {
  const period = quarterPeriod(key);
  return `${must(QUARTER_WORDS[lang][(period.quarter ?? 1) - 1], "trimestre")} ${String(period.year)}`;
}

function growthBetween(values: readonly (number | null)[], from: number, to: number): number {
  return (must(values[to], "ultimo trimestre") / must(values[from], "primo trimestre") - 1) * 100;
}

// Il tratto comune all'Italia e all'UE-27: dal primo all'ultimo trimestre che hanno tutti e due.
const PAIR_RANGE = ((): { readonly start: number; readonly end: number } => {
  let start = 0;
  while (start < GDP_QUARTERS.length && (GDP_IT[start] == null || GDP_EU[start] == null)) start += 1;
  let end = GDP_QUARTERS.length - 1;
  while (end > start && (GDP_IT[end] == null || GDP_EU[end] == null)) end -= 1;
  return { start, end };
})();

// La classifica dei 27 paesi sul tratto comune a tutti, dalla crescita più alta.
const RANKING = ((): readonly { readonly geo: string; readonly value: number }[] => {
  const lines = COUNTRY_CODES.map(geo => must(comeVa.gdp.series[geo], `PIL ${geo}`));
  let start = 0;
  while (lines.some(line => line[start] == null)) start += 1;
  let end = GDP_QUARTERS.length - 1;
  while (lines.some(line => line[end] == null)) end -= 1;
  return COUNTRY_CODES.map(geo => ({ geo, value: growthBetween(must(comeVa.gdp.series[geo], geo), start, end) })).sort((a, b) => b.value - a.value);
})();

// L'ultimo trimestre concluso entro una data: la sua fine (il primo giorno del trimestre dopo) non la supera.
function quarterEndedBy(date: string): number {
  const time = Date.parse(`${date}T00:00:00Z`);
  let found = -1;
  GDP_QUARTERS.forEach((key, index) => {
    if (quarterPeriod(key).end <= time) found = index;
  });
  return found;
}

const governmentCards = async (page: Page): Promise<readonly string[]> => (await page.locator("#governi .government-period").allInnerTexts()).map(norm);

check(run, "CRE-01", "l'h1 è «Cresciamo quanto gli altri?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open(CRE_PATH, { theme }));
    assert.equal(italian.h1, "Cresciamo quanto gli altri?");
    const english = await firstScreen(await open(CRE_PATH, { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "CRE-16",
  "la prima frase dà la crescita del PIL reale dell'Italia e dell'UE-27 negli stessi trimestri, col PIL glossato fra parentesi",
  async ({ open }) => {
    const first = must(GDP_QUARTERS[PAIR_RANGE.start], "primo trimestre comune");
    const last = must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo trimestre comune");
    const italy = growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end);
    const eu = growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end);
    for (const lang of LANGS) {
      const sentence = await readText((await open(CRE_PATH, { lang })).locator("#crescita-intro-answer"));
      const opening =
        lang === "it"
          ? `Tra il ${quarterWords(first, lang)} e il ${quarterWords(last, lang)} il prodotto interno lordo (PIL) reale italiano`
          : `Between the ${quarterWords(first, lang)} and the ${quarterWords(last, lang)}, Italian real gross domestic product (GDP)`;
      assert.ok(sentence.startsWith(opening), `${lang}: «${sentence}»`);
      assert.ok(sentence.includes(`${FORMATS[lang].one.format(Math.abs(italy))}%`), `${lang}: la crescita dell'Italia in «${sentence}»`);
      assert.ok(sentence.includes(`${FORMATS[lang].one.format(Math.abs(eu))}%`), `${lang}: la crescita dell'UE-27 in «${sentence}»`);
    }
  }
);

check(run, "CRE-17", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 390, height: 844 });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Cresciamo quanto gli altri?");
  assert.ok(screen.answerInFirstScreen, "la frase sta nel primo schermo");
  assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
});

check(run, "CRE-18", "in ordine le quattro domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  // L'ordine del documento, che è l'ordine di lettura sul telefono: dal computer la prima domanda sta
  // accanto alla frase, nella colonna di destra.
  const order = ["#crescita-intro-answer", "#italia-ue", "#recupero-2008", "#paesi", "#governi", ".related-questions"];
  const positions = await page.evaluate(selectors => {
    const nodes = selectors.map(selector => document.querySelector(selector));
    return nodes.map((node, index) => {
      const next = nodes[index + 1];
      if (node === null) return "manca";
      if (next === undefined) return "ultimo";
      if (next === null) return "manca il successivo";
      return node.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING ? "prima" : "dopo";
    });
  }, order);
  assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"], `in ordine: ${order.join(", ")}`);
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), ["Domanda 1 di 4", "Domanda 2 di 4", "Domanda 3 di 4", "Domanda 4 di 4"]);
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
    "Quando siamo tornati al livello del 2008?",
    "E gli altri paesi?",
    "Il divario cambia nei periodi dei governi?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  // «Continua» viaggia nel blocco finale con le altre domande del gruppo (renderRelatedQuestions).
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(run, "CRE-19", "domanda 1: la cifra è la crescita dell'Italia; Italia e UE-27 sugli stessi trimestri, sulla stessa scala", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  const card = page.locator("#italia-ue");
  const italy = signedPercent(growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end));
  const eu = signedPercent(growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end));
  assert.equal(await readText(card.locator(".playground-answer b")), italy);
  assert.equal(
    await readText(card.locator(".playground-answer span")),
    `Italia, dal ${quarterLabel(must(GDP_QUARTERS[PAIR_RANGE.start], "primo"))} al ${quarterLabel(must(GDP_QUARTERS[PAIR_RANGE.end], "ultimo"))}`
  );
  assert.match(await readText(card.locator(".playground-answer small")), /calcolo del portale/);
  assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Italia", "UE-27"]);
  assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm), [italy, eu]);
  const widths = await card.locator(".bar-row-bar").evaluateAll(bars => bars.map(bar => bar.getBoundingClientRect().width));
  const track = must(await card.locator(".bar-row-track").first().boundingBox(), "la riga").width;
  const [italyWidth = 0, euWidth = 0] = widths;
  const ratio = growthBetween(GDP_IT, PAIR_RANGE.start, PAIR_RANGE.end) / growthBetween(GDP_EU, PAIR_RANGE.start, PAIR_RANGE.end);
  assert.ok(Math.abs(Math.max(...widths) - track) <= 1, "la barra più lunga riempie la riga");
  assert.ok(Math.abs(italyWidth / euWidth - ratio) < 0.02, `le due barre stanno nel rapporto dei valori (${String(italyWidth)} / ${String(euWidth)})`);
});

check(
  run,
  "CRE-20",
  "domanda 2: il trimestre del ritorno sopra il T1 2008 viene dai punti veri; il grafico parte da 100 al T1 2008 e la tabella ha tutti i trimestri",
  async ({ open }) => {
    const base = GDP_QUARTERS.indexOf("2008-Q1");
    const level = must(GDP_IT[base], "PIL italiano nel T1 2008");
    let fell = false;
    let back = -1;
    for (let index = base + 1; index < GDP_IT.length && back < 0; index += 1) {
      const value = GDP_IT[index];
      if (value == null) continue;
      if (value < level) fell = true;
      else if (fell && value > level) back = index;
    }
    assert.ok(back > base, "il PIL italiano è tornato sopra il livello del T1 2008");
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    const card = page.locator("#recupero-2008");
    assert.equal(await readText(card.locator(".playground-answer b")), quarterLabel(must(GDP_QUARTERS[back], "trimestre del ritorno")));
    assert.match(await readText(card.locator(".playground-answer span")), /livello del T1 2008/);
    // Il grafico: l'Italia e l'UE-27, tutte e due a 100 nel T1 2008.
    await page.locator("#growth-recovery-chart svg").waitFor();
    const lines = await page.evaluate(() => {
      const library: unknown = Reflect.get(window, "echarts");
      const node = document.getElementById("growth-recovery-chart");
      if (
        node === null ||
        typeof library !== "object" ||
        library === null ||
        !("getInstanceByDom" in library) ||
        typeof library.getInstanceByDom !== "function"
      )
        return [];
      const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
      if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return [];
      const option: unknown = Reflect.apply(instance.getOption, instance, []);
      const series: unknown = typeof option === "object" && option !== null && "series" in option ? option.series : null;
      if (!Array.isArray(series)) return [];
      return series.map((item: unknown) => {
        const id = typeof item === "object" && item !== null && "id" in item ? String(item.id) : "";
        const raw: unknown = typeof item === "object" && item !== null && "data" in item ? item.data : [];
        return { id, data: Array.isArray(raw) ? raw.map((value: unknown) => (typeof value === "number" ? value : null)) : [] };
      });
    });
    assert.deepEqual(lines.map(line => line.id).sort(), ["EU27_2020", "IT"]);
    for (const line of lines) assert.ok(Math.abs((line.data[base] ?? NaN) - 100) < 1e-9, `${line.id}: 100 nel T1 2008`);
    const rows = await card.locator('[data-growth-table="recovery"] tbody tr').count();
    assert.equal(rows, GDP_QUARTERS.length, "un trimestre per riga, tutti");
    const baseRow = await card.locator('[data-growth-table="recovery"] tbody tr', { hasText: "T1 2008" }).first().locator("th, td").allTextContents();
    assert.deepEqual(baseRow.map(norm), ["T1 2008", "100,0", "100,0"]);
  }
);

check(
  run,
  "CRE-21",
  "domanda 3: la posizione dell'Italia fra i 27; la prima vista ha 8 paesi dal più basso, Italia compresa e in primario",
  async ({ open }) => {
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    const card = page.locator("#paesi");
    const rank = RANKING.findIndex(row => row.geo === "IT") + 1;
    assert.equal(RANKING.length, 27);
    assert.equal(await readText(card.locator(".playground-answer b")), `${String(rank)}ª su 27`);
    assert.match(
      await readText(card.locator(".playground-answer small")),
      new RegExp(`${signedPercent(must(RANKING[0], "primo").value).replace("+", "\\+")}\\.$`)
    );
    const shown = card.locator(".ranking-shown");
    assert.match(await readText(shown.locator("h3")), /8 paesi su 27$/);
    const lowest = [...RANKING].reverse().slice(0, 8);
    assert.ok(
      lowest.some(row => row.geo === "IT"),
      "con lo snapshot di oggi l'Italia è fra gli otto più bassi"
    );
    assert.deepEqual(
      (await shown.locator(".bar-row-figure").allInnerTexts()).map(norm),
      lowest.map(row => signedPercent(row.value))
    );
    const italyRow = shown.locator(".bar-row", { has: page.locator(".bar-row-name", { hasText: /^Italia$/ }) });
    assert.match((await italyRow.locator(".bar-row-bar").getAttribute("class")) ?? "", /is-answer/, "la barra dell'Italia è la risposta");
    assert.equal(await shown.locator(".bar-row-bar.is-answer").count(), 1, "una barra sola in primario");
  }
);

check(run, "CRE-22", "«Mostra tutti i 27 paesi» si apre e si chiude con il clic, Invio e Spazio; il fuoco resta sul pulsante", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 390, height: 844 });
  const details = page.locator("#paesi-tutti");
  const summary = details.locator("> summary");
  const isOpen = async (): Promise<boolean> => details.evaluate(node => node instanceof HTMLDetailsElement && node.open);
  assert.equal(await readText(summary), "Mostra tutti i 27 paesi");
  await summary.click();
  assert.equal(await isOpen(), true, "il clic apre");
  assert.equal(await details.locator(".bar-row:visible").count(), 27, "aperto: tutti i 27 paesi");
  assert.equal(await page.locator("#paesi .ranking-shown").isVisible(), false, "la prima vista lascia il posto all'elenco completo");
  assert.equal(await readText(summary), "Mostra solo 8 paesi");
  await summary.click();
  assert.equal(await isOpen(), false, "il secondo clic chiude");
  assert.equal(await page.locator("#paesi .ranking-shown").isVisible(), true, "chiuso: torna la prima vista");
  await summary.focus();
  await page.keyboard.press("Enter");
  assert.equal(await isOpen(), true, "Invio apre");
  await page.keyboard.press("Space");
  assert.equal(await isOpen(), false, "Spazio chiude");
  assert.equal(await summary.evaluate(node => node === document.activeElement), true, "il fuoco resta sul pulsante");
  const overflow = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
});

check(run, "CRE-23", "domanda 3: nei dettagli la tabella ha tutti i 27 paesi, anche con l'elenco chiuso", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  const table = page.locator('#paesi [data-growth-table="countries"] tbody tr');
  assert.equal(await table.count(), 27);
  const first = norm((await table.first().textContent()) ?? "");
  assert.ok(first.endsWith(signedPercent(must(RANKING[0], "primo").value)), `la prima riga è la crescita più alta: ${first}`);
  assert.equal(await page.locator("#paesi-tutti").evaluate(node => node instanceof HTMLDetailsElement && node.open), false, "l'elenco resta chiuso");
});

check(
  run,
  "CRE-24",
  "domanda 4: una scheda per governo in ordine di tempo, durata dalle date e trimestri conclusi distinti, ultimo periodo parziale, stessa scala",
  async ({ open }) => {
    const page = await open(CRE_PATH, { width: 1280, height: 800 });
    const cards = await governmentCards(page);
    assert.equal(cards.length, GOVERNMENTS.length);
    GOVERNMENTS.forEach((government, index) => {
      const text = must(cards[index], `scheda ${government.name}`);
      assert.ok(text.startsWith(government.name), `in ordine di tempo: ${text.slice(0, 40)}`);
      const from = quarterEndedBy(government.start);
      const to = government.end === null ? PAIR_RANGE.end : quarterEndedBy(government.end);
      const until = government.end === null ? quarterPeriod(must(GDP_QUARTERS[to], "ultimo trimestre")).end : Date.parse(`${government.end}T00:00:00Z`);
      const months = Math.round((until - Date.parse(`${government.start}T00:00:00Z`)) / 864e5 / (365.25 / 12));
      assert.ok(text.includes(`${String(months)} mesi`), `${government.name}: ${String(months)} mesi in «${text}»`);
      assert.ok(
        text.includes(`Confronto fra il ${quarterLabel(must(GDP_QUARTERS[from], "da"))} e il ${quarterLabel(must(GDP_QUARTERS[to], "a"))}`),
        `${government.name}: i trimestri confrontati`
      );
      // Nessuna annualizzazione: la variazione è fra i due trimestri, qualunque sia la durata.
      const italy = growthBetween(GDP_IT, from, to);
      const eu = growthBetween(GDP_EU, from, to);
      assert.ok(text.includes(signedPercent(italy)) && text.includes(signedPercent(eu)), `${government.name}: Italia e UE-27`);
      assert.equal(text.includes("in carica"), government.end === null, `${government.name}: in carica solo l'ultimo`);
      assert.equal(text.includes("periodo parziale"), government.end === null, `${government.name}: parziale solo l'ultimo`);
    });
    // La stessa scala in ogni scheda: le tacche uguali, e ogni barra lunga quanto il suo valore sul limite comune.
    const ticks = await page.locator("#governi .gap-scale-ticks").allInnerTexts();
    assert.equal(new Set(ticks.map(norm)).size, 1, `le tacche: ${[...new Set(ticks)].join(" | ")}`);
    const limit = Number(norm(must(ticks[0], "tacche")).split(" ").at(-1)?.replace("+", ""));
    const measured = await page.locator("#governi .gap-row").evaluateAll(rows =>
      rows.map(row => {
        const half = row.querySelector(".gap-row-half")?.getBoundingClientRect().width ?? 0;
        const bars = [...row.querySelectorAll(".gap-row-bar")].map(bar => bar.getBoundingClientRect().width);
        return { half, bar: Math.max(...bars), figure: row.querySelector(".gap-row-figure")?.textContent ?? "" };
      })
    );
    for (const row of measured) {
      const value = Math.abs(Number(row.figure.replace(/[+−%]/g, "").replace(",", ".")));
      assert.ok(
        Math.abs(row.bar - (value / limit) * row.half) <= 1.5,
        `${row.figure}: ${String(row.bar)} px su ${String(row.half)} px, limite ${String(limit)}`
      );
    }
    const callout = page.locator("#governi .card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    assert.match(await readText(callout), /non l’effetto di un governo/);
  }
);

check(run, "CRE-25", "i link della pagina di prima (?governo=, ?paesi=, #come-va-card) portano alle domande nuove", async ({ open }) => {
  for (const [address, hash] of [
    [`${CRE_PATH}?governo=renzi`, "#governi"],
    [`${CRE_PATH}?paesi=EU27_2020,PL`, "#paesi"],
    [`${CRE_PATH}#come-va-card`, "#governi"]
  ] as const) {
    const page = await open(address, { width: 1280, height: 800 });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${address}: i parametri di prima si tolgono`);
    assert.equal(url.hash, hash, address);
  }
});

check(run, "CRE-26", "nessuna causa e nessuna classifica dei governi: la pagina descrive variazioni osservate", async ({ open }) => {
  const page = await open(CRE_PATH, { width: 1280, height: 800 });
  await openAllDetails(page);
  const text = norm(await page.locator("main").innerText());
  assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|\bcrisi\b|merito/i);
  assert.doesNotMatch(text, /miglior governo|peggior governo|classifica dei governi/i);
});

// ─── PRF ─────────────────────────────────────────────────────────────────────────────────────
// /pressione-fiscale sul modello A2 (29 ottobre 2026, consegna in docs/design/developer-handoff,
// «Pressione fiscale»): l'apertura con la risposta, poi cinque domande. Le cifre attese si rifanno qui a
// mano da come-va.json (blocchi taxes e corporateTaxes), senza src/site/tax-burden-model.ts, così un
// errore del modello non si copia nel test.

const PRF_PATH = "/pressione-fiscale";
const TAX_YEARS = comeVa.taxes.years;
const TAX_IT = must(comeVa.taxes.series["IT"], "pressione fiscale dell'Italia");
const TAX_EU = must(comeVa.taxes.series["EU27_2020"], "pressione fiscale dell'UE-27");
const TAX_COUNTRIES = comeVa.geographies.filter(geo => geo.length === 2 && geo === geo.toUpperCase());

// L'ultimo anno in cui tutte le serie date hanno un dato.
function lastShared(lines: readonly (readonly (number | null)[])[]): number {
  let index = TAX_YEARS.length - 1;
  while (index >= 0 && lines.some(line => line[index] == null)) index -= 1;
  return index;
}

// L'ultimo anno con un dato, fino a until compreso.
function lastUntil(values: readonly (number | null)[], until: number): number {
  let index = Math.min(until, values.length - 1);
  while (index >= 0 && values[index] == null) index -= 1;
  return index;
}

const TAX_COMMON = lastShared([TAX_IT, TAX_EU]);
const TAX_ALL = lastShared([...TAX_COUNTRIES.map(geo => must(comeVa.taxes.series[geo], geo)), TAX_EU]);
const taxAt = (values: readonly (number | null)[], index: number): number => must(values[index], `pressione fiscale all'anno ${String(index)}`);
const prfPercent = (value: number, lang: Lang = "it"): string => `${FORMATS[lang].one.format(value)}%`;
const prfThe = (value: number): string => `${["lo ", "l’", "il "][articleKind(value)] ?? "il "}${prfPercent(value)}`;
const prfPoints = (value: number): string => (value === 0 ? "invariata" : `${signText(value)}${FORMATS.it.one.format(Math.abs(value))} punti`);
const tenth = (value: number): number => Math.round(value * 10) / 10;

// I paesi nell'anno comune a tutti, dal rapporto più alto (a parità, in ordine di sigla).
const TAX_RANKING = TAX_COUNTRIES.map(geo => ({ geo, value: taxAt(must(comeVa.taxes.series[geo], geo), TAX_ALL) })).sort(
  (a, b) => b.value - a.value || a.geo.localeCompare(b.geo)
);

// I periodi dei governi: l'ultimo anno con il dato italiano non successivo all'anno dell'insediamento e
// l'ultimo non successivo all'anno della fine (per il governo in carica, l'ultimo pubblicato).
function yearUntil(isoDate: string): number {
  return TAX_YEARS.reduce((found, year, index) => (Number(year) <= Number(isoDate.slice(0, 4)) ? index : found), -1);
}

const TAX_PERIODS = GOVERNMENTS.map(government => {
  const from = lastUntil(TAX_IT, yearUntil(government.start));
  const to = government.end === null ? lastUntil(TAX_IT, TAX_IT.length - 1) : lastUntil(TAX_IT, yearUntil(government.end));
  const lastYear = Number(TAX_YEARS[to]);
  const until = government.end === null ? Date.UTC(lastYear + 1, 0, 1) : Date.parse(`${government.end}T00:00:00Z`);
  const months = Math.round((until - Date.parse(`${government.start}T00:00:00Z`)) / 864e5 / (365.25 / 12));
  return { government, from, to, months, change: tenth(taxAt(TAX_IT, to) - taxAt(TAX_IT, from)) };
});

// La larghezza di una barra rispetto alla sua riga.
async function barShare(bar: Locator, track: Locator): Promise<number> {
  const width = must(await bar.boundingBox(), "barra").width;
  const whole = must(await track.boundingBox(), "riga").width;
  return width / whole;
}

// Il limite della scala da zero, letto dalla tacca a destra sotto le barre («50% del PIL»).
async function scaleLimit(locator: Locator): Promise<number> {
  const text = await readText(locator.locator(".bar-scale > span").last());
  return Number(text.split("%")[0]?.replace(",", "."));
}

check(run, "PRF-01", "l'h1 è «Quanto pesano tasse e contributi sul PIL?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open(PRF_PATH, { theme }));
    assert.equal(italian.h1, "Quanto pesano tasse e contributi sul PIL?");
    const english = await firstScreen(await open(PRF_PATH, { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "PRF-09",
  "la prima frase dà la pressione fiscale dell'Italia e dell'UE-27 nello stesso anno, scioglie la sigla PIL e dice che non è un'aliquota personale",
  async ({ open }) => {
    const year = must(TAX_YEARS[TAX_COMMON], "ultimo anno comune");
    const italy = taxAt(TAX_IT, TAX_COMMON);
    const eu = taxAt(TAX_EU, TAX_COMMON);
    const italian = await readText((await open(PRF_PATH)).locator("#pressione-fiscale-intro-answer"));
    assert.equal(
      italian,
      `Nel ${year} imposte e contributi sociali erano ${prfThe(italy)} del prodotto interno lordo (PIL) in Italia e ${prfThe(eu)} nell’UE-27. È un rapporto aggregato, non l’aliquota pagata da una singola persona.`
    );
    const english = await readText((await open(PRF_PATH, { lang: "en" })).locator("#pressione-fiscale-intro-answer"));
    assert.ok(
      english.startsWith(
        `In ${year}, taxes and social contributions were ${prfPercent(italy, "en")} of gross domestic product (GDP) in Italy and ${prfPercent(eu, "en")} in the EU-27.`
      ),
      english
    );
  }
);

check(run, "PRF-10", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const page = await open(PRF_PATH, { width: 390, height: 844 });
  const screen = await firstScreen(page);
  assert.equal(screen.h1, "Quanto pesano tasse e contributi sul PIL?");
  assert.ok(screen.answerInFirstScreen, "la frase sta nel primo schermo");
  assert.deepEqual(screen.controlsBeforeAnswer, [], "nessun comando prima della frase");
});

check(run, "PRF-11", "in ordine le cinque domande, numerate, senza scheda scura, poi «Continua» e le altre domande del gruppo", async ({ open }) => {
  const page = await open(PRF_PATH, { width: 1280, height: 800 });
  const order = ["#pressione-fiscale-intro-answer", "#livello", "#storia", "#paesi", "#governi", "#imprese", ".related-questions"];
  const positions = await page.evaluate(selectors => {
    const nodes = selectors.map(selector => document.querySelector(selector));
    return nodes.map((node, index) => {
      const next = nodes[index + 1];
      if (node === null) return "manca";
      if (next === undefined) return "ultimo";
      if (next === null) return "manca il successivo";
      return node.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING ? "prima" : "dopo";
    });
  }, order);
  assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"], `in ordine: ${order.join(", ")}`);
  assert.deepEqual(
    await page.locator("main .thread-question").allInnerTexts(),
    [1, 2, 3, 4, 5].map(n => `Domanda ${String(n)} di 5`)
  );
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(norm), [
    "È sempre stata sopra l’UE-27?",
    "E negli altri paesi?",
    "Come cambia nei periodi dei governi?",
    "Quanto pesano le imposte sui redditi delle società?"
  ]);
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  assert.equal(await page.locator(".related-questions .next-chapter").count(), 1, "«Continua» in fondo, con le altre domande");
});

check(
  run,
  "PRF-12",
  "domanda 1: la cifra è la pressione fiscale italiana; Italia e UE-27 nello stesso anno su una scala che parte da zero",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#livello");
    const italy = taxAt(TAX_IT, TAX_COMMON);
    const eu = taxAt(TAX_EU, TAX_COMMON);
    assert.equal(await readText(card.locator(".playground-answer b")), prfPercent(italy));
    assert.ok((await readText(card.locator(".playground-answer span"))).endsWith(must(TAX_YEARS[TAX_COMMON], "anno")));
    assert.match(await readText(card.locator(".playground-answer small")), /punti percentuali/);
    assert.deepEqual((await card.locator(".bar-row-name").allInnerTexts()).map(norm), ["Italia", "UE-27"]);
    assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm), [prfPercent(italy), prfPercent(eu)]);
    const limit = await scaleLimit(card);
    assert.ok(limit >= Math.max(italy, eu), `la scala (${String(limit)}) contiene i due valori`);
    const tracks = card.locator(".bar-row-track");
    const bars = card.locator(".bar-row-bar");
    for (const [index, value] of [italy, eu].entries()) {
      const share = await barShare(bars.nth(index), tracks.nth(index));
      assert.ok(
        Math.abs(share - value / limit) < 0.01,
        `la barra ${String(index + 1)} è lunga ${share.toFixed(3)} della riga, il valore ${(value / limit).toFixed(3)}`
      );
    }
  }
);

check(
  run,
  "PRF-13",
  "domanda 2: gli anni sotto l'UE-27 contati sui soli anni con tutti e due i dati; il grafico e la tabella hanno tutti gli anni, i buchi restano buchi",
  async ({ open }) => {
    const both = TAX_YEARS.map((_, index) => index).filter(index => TAX_IT[index] != null && TAX_EU[index] != null);
    const below = both.filter(index => taxAt(TAX_IT, index) < taxAt(TAX_EU, index)).length;
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#storia");
    assert.equal(await readText(card.locator(".playground-answer b")), `${String(below)} su ${String(both.length)}`);
    await page.locator("#tax-history-chart svg").waitFor();
    const lines = await page.evaluate(() => {
      const library: unknown = Reflect.get(window, "echarts");
      const node = document.getElementById("tax-history-chart");
      if (
        node === null ||
        typeof library !== "object" ||
        library === null ||
        !("getInstanceByDom" in library) ||
        typeof library.getInstanceByDom !== "function"
      )
        return [];
      const instance: unknown = Reflect.apply(library.getInstanceByDom, library, [node]);
      if (typeof instance !== "object" || instance === null || !("getOption" in instance) || typeof instance.getOption !== "function") return [];
      const option: unknown = Reflect.apply(instance.getOption, instance, []);
      const series: unknown = typeof option === "object" && option !== null && "series" in option ? option.series : null;
      if (!Array.isArray(series)) return [];
      return series.map((item: unknown) => {
        const id = typeof item === "object" && item !== null && "id" in item ? String(item.id) : "";
        const raw: unknown = typeof item === "object" && item !== null && "data" in item ? item.data : [];
        return { id, data: Array.isArray(raw) ? raw.map((value: unknown) => (typeof value === "number" ? value : null)) : [] };
      });
    });
    const byId = new Map(lines.map(line => [line.id, line.data]));
    assert.deepEqual(byId.get("IT"), [...TAX_IT], "la linea dell'Italia è la serie Eurostat");
    assert.deepEqual(byId.get("EU27_2020"), [...TAX_EU], "la linea dell'UE-27 ha i suoi buchi, non zeri");
    const rows = card.locator('[data-tax-table="history"] tbody tr');
    assert.equal(await rows.count(), TAX_YEARS.length, "un anno per riga, tutti");
    const missing = TAX_YEARS.findIndex((_, index) => TAX_IT[index] != null && TAX_EU[index] == null);
    if (missing >= 0) {
      const cells = (
        await rows
          .filter({ hasText: must(TAX_YEARS[missing], "anno") })
          .first()
          .locator("th, td")
          .allTextContents()
      ).map(norm);
      assert.equal(cells[2], "n.d.", "l'anno senza UE-27 è «n.d.», non zero");
      assert.ok((await readText(card.locator(".playground-answer small"))).includes(must(TAX_YEARS[missing], "anno")), "la nota dice quale anno manca");
    }
  }
);

check(
  run,
  "PRF-14",
  "domanda 3: otto paesi dal rapporto più alto con l'Italia in primario, la linea dell'UE-27 nello stesso anno e sulla stessa scala, i 27 nella tabella",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#paesi");
    const italy = must(
      TAX_RANKING.find(row => row.geo === "IT"),
      "Italia"
    );
    assert.equal(await readText(card.locator(".playground-answer b")), `${String(TAX_RANKING.filter(row => row.value > italy.value).length)} su 26`);
    const top = TAX_RANKING.slice(0, 8);
    const shown = top.some(row => row.geo === "IT") ? top : [...TAX_RANKING.slice(0, 7), italy];
    assert.deepEqual(
      (await card.locator(".bar-row-figure").allInnerTexts()).map(norm),
      shown.map(row => prfPercent(row.value))
    );
    assert.match(await readText(card.locator(".chart-panel h3")), new RegExp(`^8 paesi su 27, .*${must(TAX_YEARS[TAX_ALL], "anno")}$`));
    assert.equal(await card.locator(".bar-row-bar.is-answer").count(), 1, "una barra sola in primario");
    const italyRow = card.locator(".bar-row", { has: page.locator(".bar-row-name", { hasText: /^Italia$/ }) });
    assert.match((await italyRow.locator(".bar-row-bar").getAttribute("class")) ?? "", /is-answer/);
    const limit = await scaleLimit(card);
    const eu = taxAt(TAX_EU, TAX_ALL);
    const shares = await card.locator(".bar-row-track").evaluateAll(tracks =>
      tracks.map(track => {
        const line = track.querySelector(".bar-row-reference");
        return line === null ? -1 : line.getBoundingClientRect().width / track.getBoundingClientRect().width;
      })
    );
    assert.equal(shares.length, 8);
    for (const share of shares)
      assert.ok(Math.abs(share - eu / limit) < 0.01, `la linea dell'UE-27 a ${share.toFixed(3)} della riga, attesa ${(eu / limit).toFixed(3)}`);
    assert.ok((await readText(card.locator(".bar-reference-note"))).includes(prfPercent(eu)), "la frase nomina l'UE-27 e il suo valore");
    const table = card.locator('[data-tax-table="countries"] tbody tr');
    assert.equal(await table.count(), 27, "la tabella ha sempre tutti i 27 paesi");
  }
);

check(
  run,
  "PRF-15",
  "domanda 4: una scheda per governo in ordine di tempo, durata dalle date e anni confrontati distinti, ultimo periodo parziale, stessa scala",
  async ({ open }) => {
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const cards = (await page.locator("#governi .government-period").allInnerTexts()).map(norm);
    assert.equal(cards.length, GOVERNMENTS.length);
    TAX_PERIODS.forEach((item, index) => {
      const text = must(cards[index], `scheda ${item.government.name}`);
      assert.ok(text.startsWith(item.government.name), `in ordine di tempo: ${text.slice(0, 40)}`);
      assert.ok(text.includes(`${String(item.months)} mesi`), `${item.government.name}: ${String(item.months)} mesi in «${text}»`);
      assert.ok(
        text.includes(`Confronto fra il ${must(TAX_YEARS[item.from], "da")} e il ${must(TAX_YEARS[item.to], "a")}`),
        `${item.government.name}: gli anni confrontati`
      );
      // Nessuna annualizzazione: la variazione è la differenza fra i due anni, qualunque sia la durata.
      assert.ok(text.includes(prfPoints(item.change)), `${item.government.name}: ${prfPoints(item.change)} in «${text}»`);
      assert.equal(text.includes("in carica"), item.government.end === null, `${item.government.name}: in carica solo l'ultimo`);
      assert.equal(text.includes("periodo parziale"), item.government.end === null, `${item.government.name}: parziale solo l'ultimo`);
    });
    const current = must(TAX_PERIODS.at(-1), "governo in carica");
    assert.equal(await readText(page.locator("#governi .playground-answer b")), prfPoints(current.change));
    const ticks = await page.locator("#governi .gap-scale-ticks").allInnerTexts();
    assert.equal(new Set(ticks.map(norm)).size, 1, `le tacche: ${[...new Set(ticks)].join(" | ")}`);
    const limit = Number(norm(must(ticks[0], "tacche")).split(" ").at(-1)?.replace("+", "").replace(",", "."));
    const measured = await page.locator("#governi .gap-row").evaluateAll(rows =>
      rows.map(row => {
        const half = row.querySelector(".gap-row-half")?.getBoundingClientRect().width ?? 0;
        const bars = [...row.querySelectorAll(".gap-row-bar")].map(bar => bar.getBoundingClientRect().width);
        return { half, bar: Math.max(...bars) };
      })
    );
    measured.forEach((row, index) => {
      const value = Math.abs(must(TAX_PERIODS[index], "periodo").change);
      assert.ok(
        Math.abs(row.bar - (value / limit) * row.half) <= 1.5,
        `${String(value)}: ${String(row.bar)} px su ${String(row.half)} px, limite ${String(limit)}`
      );
    });
    const callout = page.locator("#governi .card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    assert.match(await readText(callout), /non l’effetto di un governo/);
    const table = page.locator('#governi [data-tax-table="governments"] tbody tr');
    assert.equal(await table.count(), GOVERNMENTS.length);
  }
);

check(run, "PRF-06", "le variazioni della pressione fiscale sono in punti, non in percentuale", async ({ open }) => {
  const page = await open(PRF_PATH);
  const figures = (await page.locator("#governi .gap-row-figure").allInnerTexts()).map(norm);
  assert.equal(figures.length, GOVERNMENTS.length);
  for (const figure of [...figures, await readText(page.locator("#governi .playground-answer b"))])
    assert.match(figure, /^([+−±][0-9]+,[0-9] punti|invariata)$/, `variazione «${figure}»`);
  // «punti percentuali» per esteso dove la differenza compare la prima volta, nella domanda 1.
  assert.match(await readText(page.locator("#livello .playground-answer small")), /punti percentuali/);
});

check(
  run,
  "PRF-16",
  "domanda 5: le imposte sui redditi delle società di cinque paesi nello stesso anno, con il segno dei dati provvisori e il limite di lettura visibile",
  async ({ open }) => {
    const block = comeVa.corporateTaxes;
    const geos = ["IT", "DE", "FR", "ES", "EU27_2020"] as const;
    let index = block.years.length - 1;
    while (index >= 0 && geos.some(geo => block.series[geo][index] == null)) index -= 1;
    const year = must(block.years[index], "anno comune delle imposte societarie");
    const page = await open(PRF_PATH, { width: 1280, height: 800 });
    const card = page.locator("#imprese");
    const italy = must(block.series.IT[index], "Italia");
    assert.equal(await readText(card.locator(".playground-answer b")), `${prfPercent(italy)} del PIL`);
    assert.ok((await readText(card.locator(".playground-answer span"))).endsWith(year));
    const expected = geos
      .map(geo => {
        const value = must(block.series[geo][index], geo);
        const flag = block.flags[geo][year] ?? "";
        return flag ? `${prfPercent(value)} (${flag})` : prfPercent(value);
      })
      .sort();
    assert.deepEqual((await card.locator(".bar-row-figure").allInnerTexts()).map(norm).sort(), expected, "i cinque valori, con il loro flag");
    assert.equal(await card.locator(".bar-row-bar.is-answer").count(), 1, "una barra sola in primario");
    const provisional = geos.filter(geo => (block.flags[geo][year] ?? "").includes("p"));
    const caption = await readText(card.locator(".card-caption"));
    assert.ok(provisional.length ? caption.startsWith("Dato provvisorio (p)") : caption.startsWith("Nessuno dei"), caption);
    const callout = card.locator(".card-callout");
    assert.equal(await callout.isVisible(), true, "il limite di lettura si vede senza aprire nulla");
    assert.match(await readText(callout), /D51B_C2/);
    assert.match(await readText(callout), /non è l’aliquota/);
    assert.equal(await card.locator('[data-tax-table="corporate"] tbody tr').count(), 5);
  }
);

// D38 ha fissato la regola: Italia e UE-27 si confrontano sullo stesso anno; l'anno con il solo dato
// italiano non entra nel confronto e la pagina lo dice.
check(run, "PRF-07", "Italia e UE-27 sullo stesso anno: l'anno con il solo dato italiano non entra nel confronto della domanda 1", async ({ open }) => {
  const page = await open(PRF_PATH);
  const lastItaly = lastUntil(TAX_IT, TAX_IT.length - 1);
  const label = await readText(page.locator("#livello .playground-answer span"));
  assert.ok(label.endsWith(must(TAX_YEARS[TAX_COMMON], "ultimo anno comune")), label);
  if (lastItaly > TAX_COMMON) assert.ok(!label.endsWith(must(TAX_YEARS[lastItaly], "ultimo anno italiano")), "la domanda 1 non va oltre l'ultimo anno comune");
});

check(run, "PRF-08", "la glossa della pressione fiscale sta sopra il grafico, a tutte le larghezze", async ({ open }) => {
  for (const width of [390, 820, 1280]) {
    const page = await open(PRF_PATH, { width, height: width === 820 ? 1180 : 844 });
    const link = page.locator('main a.term-link[href="/vocabolario#pressione-fiscale"]');
    assert.equal(await link.count(), 1);
    const gloss = must(await link.boundingBox(), "glossa");
    const chart = must(await page.locator("#tax-history-chart").boundingBox(), "grafico");
    assert.ok(gloss.y + gloss.height <= chart.y, `a ${String(width)} px la glossa sta sopra il grafico`);
  }
});

check(run, "PRF-17", "i link della pagina di prima (?governo=, ?paesi=, #come-va-card, #come-va) portano alle domande nuove", async ({ open }) => {
  for (const [address, hash] of [
    [`${PRF_PATH}?governo=renzi`, "#governi"],
    [`${PRF_PATH}?paesi=EU27_2020,PL`, "#paesi"],
    [`${PRF_PATH}#come-va-card`, "#governi"],
    [`${PRF_PATH}#come-va`, "#livello"]
  ] as const) {
    const page = await open(address, { width: 1280, height: 800 });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${address}: i parametri di prima si tolgono`);
    assert.equal(url.hash, hash, address);
  }
});

check(run, "PRF-18", "nessuna causa e nessuna classifica dei governi; a 390 px nessuno scorrimento di lato", async ({ open }) => {
  const page = await open(PRF_PATH, { width: 390, height: 844 });
  await openAllDetails(page);
  const text = norm(await page.locator("main").innerText());
  assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|crisi|merito/i);
  assert.doesNotMatch(text, /miglior governo|peggior governo|classifica dei governi/i);
  const overflow = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
});
