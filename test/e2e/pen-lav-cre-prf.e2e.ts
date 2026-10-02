// I controlli di docs/comportamento-atteso.md per /pensioni (PEN), /lavoro (LAV), /crescita (CRE) e
// /pressione-fiscale (PRF). I numeri attesi si ricavano da public/data/pensions.json e come-va.json
// con le funzioni pure del sito (workersRatio, governmentSpan…), non si scrivono a mano: la
// prossima sincronizzazione li cambia. Gli strumenti di misura comuni stanno in harness.ts; qui
// ci sono solo i comandi di queste pagine (le schede, la fila degli anni, la legenda dei paesi).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Locator, Page } from "playwright";
import { must } from "../../src/site/errors.ts";
import { governmentSpan, growthLead, labourLead, lastObservedIndex, quarterPeriod, taxLead, yearPeriod } from "../../src/site/come-va-model.ts";
import type { GovernmentSpan, Lead, Period } from "../../src/site/come-va-model.ts";
import { EN } from "../../src/site/i18n/en.ts";
import { translator } from "../../src/site/leads.ts";
import { workersBreaks, workersRatio } from "../../src/site/pensions-model.ts";
import { numberFormat } from "../../src/site/text.ts";
import { isComeVaSnapshot, isPensionsSnapshot } from "../../src/site/types.ts";
import type { ComeVaSnapshot, Government, PensionsSnapshot } from "../../src/site/types.ts";
import {
  LANGS,
  THEMES,
  check,
  firstScreen,
  horizontalOverflow,
  scrollToTop,
  settle,
  sharedUrls,
  startE2E,
  toConfirm,
  toggleEuroSwitch,
  euroSwitchChecked,
  startCompare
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

const NBSP = String.fromCharCode(0xa0);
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

// ─── Comandi delle schede di /pensioni ───────────────────────────────────────────────────────

const SCENE_CARD = {
  spend: "#pensions-playground",
  funding: "#pensions-funding",
  workers: "#pensions-workers",
  pensioners: "#pensions-pensioners",
  retirement: "#pensions-retirement"
} as const;
type Scene = keyof typeof SCENE_CARD;
const SCENES: readonly Scene[] = ["spend", "funding", "workers", "pensioners", "retirement"];

function card(page: Page, scene: Scene): Locator {
  return page.locator(SCENE_CARD[scene]);
}

// Il testo che si legge (nascosto escluso), con gli spazi ridotti.
async function readText(locator: Locator): Promise<string> {
  return norm(await locator.innerText());
}

// Anche il testo dentro un <details> chiuso: serve per «Metodo e limiti», che si legge aprendolo.
async function allText(locator: Locator): Promise<string> {
  return norm((await locator.textContent()) ?? "");
}

function sliderOf(scene: Locator): Locator {
  return scene.locator('.stage-echart[role="slider"]');
}

// L'anno scelto di una scheda: quello scritto nella sua risposta.
async function answerYear(scene: Locator): Promise<number> {
  return Number(await scene.locator("[data-playground-answer] span").first().innerText());
}

// Sceglie un anno: il pulsante fra gli ultimi tre, se c'è, altrimenti le frecce sul grafico.
async function pickYear(scene: Locator, year: number): Promise<void> {
  const chip = scene.locator(`.recent-years .year-chip[data-year="${year}"]`);
  if ((await chip.count()) > 0) {
    await chip.click();
  } else {
    const slider = sliderOf(scene);
    await slider.focus();
    for (let step = 0; step < 90; step += 1) {
      const now = Number(await slider.getAttribute("aria-valuenow"));
      if (now === year) break;
      await slider.press(now < year ? "ArrowRight" : "ArrowLeft");
    }
  }
  await settle(scene.page());
  assert.equal(await answerYear(scene), year, `la scheda dovrebbe essere sul ${year}`);
}

// «Confronta due anni» fra due anni: restituisce il testo del pannello che compare.
async function compareYears(scene: Locator, from: number, to: number): Promise<string> {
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
// allowed: un contenitore i cui comandi sono ammessi nella prima schermata (la fila degli anni sopra il
// grafico, #45); vuoto = nessuno.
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

check(run, "PEN-02", "con «Rivalutato a oggi» scelto la frase non cambia cifra", async ({ open }) => {
  const page = await open("/pensioni");
  const before = await readText(page.locator("#pensioni-intro-answer"));
  await toggleEuroSwitch(page.locator("#pensions-playground .euro-switch"));
  await settle(page);
  assert.equal(await euroSwitchChecked(page.locator("#pensions-playground .euro-switch")), "true");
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

// La prima schermata secondo il design system (03-page-anatomy, «The first screen»): intestazione,
// occhiello, domanda e l'inizio della risposta sopra la piega. Per /pensioni l'inizio della risposta è la
// cifra della prima scheda; del grafico basta che si veda l'inizio.
check(
  run,
  "PEN-04",
  "a 390×844 intestazione, occhiello, domanda, frase e cifra della prima scheda sopra la piega, l'inizio del grafico in vista, nessun pulsante",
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
    const figure = await box("#pensions-playground [data-playground-answer] b", "cifra della prima scheda");
    const chart = must(await sliderOf(card(page, "spend")).boundingBox(), "grafico della spesa");
    assert.ok(header.y + header.height <= fold, "l'intestazione sta nella prima schermata");
    assert.ok(eyebrow.y + eyebrow.height <= title.y + 1, "l'occhiello sta sopra la domanda");
    assert.ok(title.y + title.height <= fold, "la domanda sta nella prima schermata");
    assert.ok(answer.y + answer.height <= fold, `la frase finisce a ${Math.round(answer.y + answer.height)} px`);
    assert.ok(figure.y + figure.height <= fold, `la cifra della prima scheda finisce a ${Math.round(figure.y + figure.height)} px, oltre la prima schermata`);
    assert.ok(chart.y >= answer.y + answer.height, `il grafico (${Math.round(chart.y)} px) viene dopo la frase`);
    assert.ok(chart.y < fold, `il grafico parte a ${Math.round(chart.y)} px, fuori dalla prima schermata`);
    // La fila degli anni sta sopra il grafico (#45): è l'unico comando ammesso, e viene dopo la cifra.
    const years = must(await page.locator("#pensions-playground .timeline-controls").first().boundingBox(), "fila degli anni");
    assert.ok(years.y >= figure.y + figure.height - 1, "la fila degli anni viene dopo la cifra della prima scheda");
    assert.deepEqual(await controlsInFirstScreen(page, "#pensions-playground .timeline-controls"), []);
    assert.deepEqual((await firstScreen(page)).controlsBeforeAnswer, []);
  }
);

check(run, "PEN-05", "quattro schede aperte nell'ordine giusto, poi due dettagli chiusi, in fondo «Continua» e le altre domande", async ({ open }) => {
  const page = await open("/pensioni");
  const order = await page.evaluate(() => {
    const ids = ["pensions-playground", "pensions-funding", "pensions-workers", "pensions-pensioners", "pension-state-detail", "pension-projections"];
    const nodes = ids.map(id => document.getElementById(id));
    const tops = nodes.map(node => (node === null ? null : Math.round(node.getBoundingClientRect().top + window.scrollY)));
    const details = nodes.slice(4).map(node => (node instanceof HTMLDetailsElement ? node.open : null));
    const keep = document.querySelector("main a[href='/debito-pubblico']");
    const related = document.querySelector(".related-questions");
    const last = nodes[5] ?? null;
    return {
      tops,
      details,
      keepAfter: keep !== null && last !== null && (last.compareDocumentPosition(keep) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      keepText: keep?.textContent.trim().slice(0, 9) ?? "",
      relatedAfter: related !== null && last !== null && (last.compareDocumentPosition(related) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    };
  });
  const tops = order.tops.map(top => must(top, "scheda della pagina"));
  assert.deepEqual(
    tops,
    [...tops].sort((a, b) => a - b),
    "l'ordine delle schede"
  );
  assert.deepEqual(order.details, [false, false], "i due dettagli sono chiusi");
  assert.equal(await card(page, "spend").locator("h2").count(), 0, "la prima scheda non ha un titolo suo");
  assert.equal(await readText(page.locator("#pensions-funding h2")), "Da dove arrivano i soldi delle pensioni?");
  assert.equal(await readText(page.locator("#pensions-workers h2")), "Quante persone lavorano per ogni pensionato?");
  assert.equal(await readText(page.locator("#pensions-pensioners h2")), "Quanti beneficiari, per tipo di pensione?");
  assert.equal(await readText(page.locator("#pension-state-detail > summary")), "Le pensioni nel bilancio dello Stato");
  assert.equal(await readText(page.locator("#pension-projections > summary")), "Chi si avvicina alla pensione: le previsioni di popolazione");
  assert.equal(order.keepAfter, true, "«Continua» sta in fondo");
  assert.equal(order.keepText, "Continua:");
  assert.equal(order.relatedAfter, true, "le altre domande del gruppo stanno in fondo");
});

check(
  run,
  "PEN-06",
  "da 992 px ogni scheda è una colonna sola da 1020 px, con risposta, anni, cifre e piede sul bordo sinistro del grafico",
  async ({ open }) => {
    for (const width of [992, 1280, 1440]) {
      const page = await open("/pensioni", { width, height: 900 });
      const layout = await page.evaluate(() =>
        [...document.querySelectorAll("article.analysis-playground")]
          .filter(article => article.checkVisibility())
          .map(article => {
            const left = (selector: string): number | null => {
              const rect = article.querySelector(selector)?.getBoundingClientRect();
              return rect === undefined ? null : Math.round(rect.left);
            };
            const head = article.querySelector(".playground-head")?.getBoundingClientRect();
            const stage = article.querySelector(".playground-stage")?.getBoundingClientRect();
            return {
              id: article.id,
              stacked: head !== undefined && stage !== undefined && stage.top >= head.bottom - 1,
              width: Math.round(article.querySelector(".stage-echart")?.getBoundingClientRect().width ?? 0),
              chart: left(".stage-echart"),
              answer: left("[data-playground-answer]"),
              years: left(".recent-years"),
              readout: left(".playground-readout > div"),
              foot: left(".playground-foot > *")
            };
          })
      );
      assert.ok(layout.length >= 4, `schede visibili a ${width} px: ${layout.length}`);
      for (const item of layout) {
        assert.ok(item.stacked, `${item.id} a ${width} px: il grafico sta accanto alla testa, non sotto`);
        if (item.chart === null) continue;
        assert.ok(item.width <= 1020 + 1, `${item.id} a ${width} px: il grafico è largo ${item.width} px, oltre la colonna da 1020`);
        for (const [name, edge] of [
          ["risposta", item.answer],
          ["fila degli anni", item.years],
          ["cifre di contorno", item.readout],
          ["piede", item.foot]
        ] as const) {
          assert.ok(
            edge !== null && Math.abs(edge - item.chart) <= 2,
            `${item.id} a ${width} px: ${name} parte a ${String(edge)} px, il grafico a ${item.chart} px`
          );
        }
      }
    }
  }
);

check(run, "PEN-07", "scheda della spesa: scegliere un anno porta cifra e grafico a quell'anno, con chip, frecce e tasti Home e Fine", async ({ open }) => {
  const page = await open("/pensioni");
  const scene = card(page, "spend");
  const row = must(
    pensions.expenditure.find(item => item.year === 2022),
    "spesa 2022"
  );
  await pickYear(scene, 2022);
  assert.equal(await scene.locator('.recent-years .year-chip[aria-pressed="true"]').getAttribute("data-year"), "2022");
  assert.ok((await readText(scene.locator("[data-playground-answer]"))).includes(billions(row.total)));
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
  assert.ok((await readText(scene.locator("[data-playground-answer]"))).includes(billions(LATEST_SPEND.total)));
});

check(
  run,
  "PEN-08",
  "scheda della spesa: «Rivalutato a oggi» rivaluta, mostra il pubblicato sotto, tratteggia gli anni scoperti e rifiuta il confronto 1995-2023",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "spend");
    assert.equal(await dashedLines(scene), 0, "senza rivalutazione nessun tratteggio");
    await toggleEuroSwitch(scene.locator(".euro-switch"));
    await settle(page);
    assert.equal(await euroSwitchChecked(scene.locator(".euro-switch")), "true");
    assert.equal(new URL(page.url()).searchParams.get("euro"), "oggi");
    const answer = await readText(scene.locator("[data-playground-answer]"));
    assert.ok(answer.includes("euro rivalutati a oggi"), answer);
    assert.ok(answer.includes(`Come pubblicato: ${billions(LATEST_SPEND.total)}`), `sotto la cifra rivalutata, quella pubblicata: ${answer}`);
    assert.ok((await dashedLines(scene)) > 0, "gli anni senza indice ISTAT sono tratteggiati");
    assert.ok((await readText(scene.locator(".timeline-price-coverage"))).startsWith("Gli anni senza indice ISTAT dei prezzi restano in euro come pubblicati"));
    const refused = await compareYears(scene, 1995, 2023);
    assert.ok(refused.includes("1995 → 2023") && refused.includes("fra due basi diverse la differenza non si calcola"), refused);
    // D36: il commutatore ha due pulsanti, e il rifiuto rimanda a quello «Come pubblicato».
    assert.ok(refused.includes("oppure torna a «Come pubblicato»"), refused);
    const second = await compareYears(scene, 2005, 2023);
    assert.ok(second.includes("Valori già rivalutati a euro"), `fra due anni coperti il confronto si calcola: ${second}`);
    await toggleEuroSwitch(scene.locator(".euro-switch"));
    await settle(page);
    assert.equal(new URL(page.url()).searchParams.get("euro"), null, "spegnendolo euro esce dall'indirizzo");
    assert.equal(await dashedLines(scene), 0);
  }
);

check(
  run,
  "PEN-09",
  "scheda del finanziamento: le voci si scelgono, le quote sono dette calcolo del portale e la fila degli anni cambia l'anno",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "funding");
    const latest = must(pensions.receipts.at(-1), "ultimo anno delle entrate");
    const share = (value: number): string => `${FORMATS.it.one.format((value / latest.total) * 100)}%`;
    const stage = await readText(scene.locator(".playground-stage"));
    assert.ok(stage.includes("Quote sul totale: calcolo del portale"), stage);
    for (const value of [latest.contributions, latest.generalGovernment, latest.other]) assert.ok(stage.includes(share(value)), `${share(value)} in ${stage}`);
    const voce = scene.locator('[data-stage-value="generalGovernment"]');
    await voce.click();
    assert.equal(await voce.getAttribute("aria-pressed"), "true");
    assert.equal(await scene.locator('[data-stage-value="contributions"]').getAttribute("aria-pressed"), "false");
    assert.equal(new URL(page.url()).searchParams.get("voce"), "generalGovernment");
    assert.equal(await readText(scene.locator("[data-playground-answer] b")), billions(latest.total), "la cifra grande resta il totale delle entrate");
    assert.ok((await readText(scene.locator(".playground-stage"))).includes(share(latest.generalGovernment)), "la quota della voce sta sulla sua barra");
    await pickYear(scene, 2022);
    const row = must(
      pensions.receipts.find(item => item.year === 2022),
      "entrate 2022"
    );
    assert.ok((await readText(scene.locator("[data-playground-answer]"))).includes(billions(row.total)));
    assert.ok((await readText(scene.locator(".playground-stage"))).includes(`${FORMATS.it.one.format((row.generalGovernment / row.total) * 100)}%`));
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
    await scene.locator('[data-stage-value="generalGovernment"]').click();
    await scene.locator("details.card-method").evaluate(node => {
      if (node instanceof HTMLDetailsElement) node.open = true;
    });
    const text = await allText(scene);
    assert.ok(!/qui (sopra|sotto)/i.test(text), `a ${width} px: ${/.{40}qui (sopra|sotto).{40}/i.exec(text)?.[0] ?? ""}`);
    assert.ok(text.includes("la voce “Fiscalità generale”"), `a ${width} px la voce non è nominata`);
  }
});

check(
  run,
  "PEN-11",
  "scheda degli occupati per pensionato a 390 px: titolo, definizioni, cifra e grafico si leggono nella stessa schermata",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 390, height: 844 });
    const scene = card(page, "workers");
    await scene.scrollIntoViewIfNeeded();
    const geometry = await scene.evaluate(node => {
      const base = node.getBoundingClientRect().top;
      const rel = (selector: string): { top: number; bottom: number } | null => {
        const rect = node.querySelector(selector)?.getBoundingClientRect();
        return rect === undefined ? null : { top: Math.round(rect.top - base), bottom: Math.round(rect.bottom - base) };
      };
      return {
        title: rel("h2"),
        lead: rel("p"),
        answer: rel("[data-playground-answer]"),
        chart: rel(".stage-echart"),
        height: Math.round(node.getBoundingClientRect().height)
      };
    });
    const answer = must(geometry.answer, "risposta");
    const chart = must(geometry.chart, "grafico");
    assert.ok(must(geometry.title, "titolo").top < 120 && must(geometry.lead, "definizioni").bottom < answer.top, JSON.stringify(geometry));
    assert.ok(
      answer.top <= 230 && answer.bottom < chart.top,
      `la cifra sta a ${answer.top}–${answer.bottom} px dal bordo della scheda (misurato nella #36: 189)`
    );
    assert.ok(chart.bottom <= 844, `il grafico finisce a ${chart.bottom} px dal bordo della scheda: oltre la prima schermata`);
    // Dalla #45 la fila degli anni sta fra la cifra e il grafico: il grafico parte sotto di lei.
    const years = must(
      await scene.evaluate(node => {
        const row = node.querySelector(".timeline-controls")?.getBoundingClientRect();
        return row === undefined ? null : Math.round(row.bottom - node.getBoundingClientRect().top);
      }),
      "fila degli anni"
    );
    assert.ok(years <= chart.top + 1, `la fila degli anni (fino a ${years} px) sta sopra il grafico (da ${chart.top} px)`);
    const lead = await readText(scene.locator("#pensions-workers-lead"));
    assert.ok(
      lead.includes("da 15 a 64 anni, in media nell’anno") && lead.includes("al 31 dicembre") && lead.includes("chi ne riceve due conta una volta"),
      lead
    );
  }
);

check(
  run,
  "PEN-12",
  "scheda degli occupati per pensionato: la risposta è «<anno> · <rapporto> · occupati per ogni pensionato · calcolo del portale», con due decimali",
  async ({ open }) => {
    const page = await open("/pensioni");
    const answer = card(page, "workers").locator("[data-playground-answer]");
    assert.equal(await readText(answer.locator("span")), String(LATEST_RATIO_YEAR));
    assert.equal(await readText(answer.locator("b")), FORMATS.it.two.format(ratioIn(LATEST_RATIO_YEAR)));
    assert.equal(await readText(answer.locator("small")), "occupati per ogni pensionato · calcolo del portale: occupati ÷ pensionati");
    const english = await open("/pensioni", { lang: "en" });
    assert.equal(await readText(card(english, "workers").locator("[data-playground-answer] b")), FORMATS.en.two.format(ratioIn(LATEST_RATIO_YEAR)));
  }
);

check(run, "PEN-13", "scheda degli occupati per pensionato: un anno senza una serie è un buco e la risposta dice «n.d.» con il motivo", async ({ open }) => {
  const page = await open("/pensioni");
  const scene = card(page, "workers");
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
  "scheda degli occupati per pensionato: occupati e pensionati in milioni, e «Metodo e limiti» dice i limiti dei due conteggi",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "workers");
    const row = must(
      WORKERS.find(item => item.year === LATEST_RATIO_YEAR),
      "ultimo anno"
    );
    const readout = await readText(scene.locator(".playground-readout"));
    assert.ok(readout.includes(`Occupati ${FORMATS.it.one.format(must(row.employed, "occupati") / 1e6)} milioni`), readout);
    assert.ok(readout.includes(`Pensionati ${FORMATS.it.one.format(must(row.pensioners, "pensionati") / 1e6)} milioni`), readout);
    // Il piede della scheda condivisa (D36): il limite più importante resta visibile sopra
    // «Metodo e limiti», gli altri stanno dentro.
    const boundary = await readText(scene.locator("#pensions-workers-boundary"));
    assert.ok(boundary.includes("non dice quanto paga ciascun occupato"), `il limite visibile: ${boundary}`);
    const method = await allText(scene.locator("details.card-method"));
    for (const phrase of [
      "Le due serie vengono da due rilevazioni diverse",
      "Chi lavora e riceve già una pensione è in tutti e due i conteggi",
      "gli occupati con più di 64 anni non sono contati",
      "Eurostat segnala un’interruzione di serie negli occupati nel 2018",
      "i due numeri non coincidono"
    ]) {
      assert.ok(method.includes(phrase), `«Metodo e limiti» non dice «${phrase}»`);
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
    assert.equal(
      await scene.locator("details.card-method").evaluate(node => node instanceof HTMLDetailsElement && node.open),
      false,
      "«Metodo e limiti» parte chiuso"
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

check(
  run,
  "PEN-18",
  "scheda dei beneficiari: la riga sul 2017-2019 dice calo e crescita con «calcolo del portale» e che Eurostat non spiega il motivo",
  async ({ open }) => {
    const page = await open("/pensioni");
    const scene = card(page, "pensioners");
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
    const note = await readText(scene.locator(".chart-note"));
    const round = (value: number): string => `${FORMATS.it.whole.format(Math.round(value / 1000))} mila`;
    assert.ok(
      note.startsWith(
        `Fra il 2017 e il 2019 i beneficiari di pensioni di vecchiaia calano di ${round(from.oldAge - to.oldAge)} e quelli di invalidità crescono di ${round(to.disability - from.disability)} (calcolo del portale sui dati Eurostat).`
      ),
      note
    );
    assert.ok(
      note.endsWith(
        flagged
          ? "Eurostat segnala un’interruzione di serie in quegli anni: la linea tratteggiata la mostra."
          : "Eurostat non segnala un’interruzione di serie in quegli anni e non ne spiega il motivo."
      ),
      note
    );
    assert.equal((await dashedLines(scene)) > 0, flagged, "la linea è tratteggiata se e solo se lo snapshot porta il flag");
  }
);

check(
  run,
  "PEN-19",
  "«Le pensioni nel bilancio dello Stato» si disegna all'apertura: missione stanziata, euro/quota, euro di oggi, fila degli anni, testo di confine",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 1280, height: 800 });
    const detail = page.locator("#pension-state-detail");
    await detail.locator("> summary").click();
    await page.waitForFunction(() => (document.querySelector("#pension-chart svg path")?.getBoundingClientRect().width ?? 0) > 100);
    await settle(page);
    assert.ok((await readText(detail.locator("#pension-value"))).includes("stanziato nel bilancio dello Stato"));
    assert.ok((await detail.locator("#pension-chart svg path").count()) > 0, "il grafico si disegna all'apertura");
    assert.ok(((await detail.locator("#pension-chart").boundingBox())?.width ?? 0) > 200, "il grafico non è largo zero");
    assert.deepEqual(await detail.locator("#pension-units button").allInnerTexts(), ["In euro", "In % delle spese finali"]);
    assert.equal(await euroSwitchChecked(detail.locator("#pension-euro .euro-switch")), "false");
    assert.ok((await detail.locator(".year-chip").count()) >= 3, "la fila degli anni");
    const story = await readText(detail.locator("#pension-story"));
    assert.ok(
      story.includes("Questo grafico misura solo la voce “Politiche previdenziali” del bilancio dello Stato, non il costo dell’intero sistema pensionistico"),
      story
    );
    assert.ok(story.includes("spesa che il bilancio autorizza, non spesa già sostenuta"), story);
    await detail.locator('#pension-units button[data-unit="share"]').click();
    await settle(page);
    assert.ok((await readText(detail.locator("#pension-value"))).includes("delle spese finali autorizzate"));
    assert.ok(
      (await readText(detail.locator("#pension-euro"))).includes("non cambia con l’inflazione") ||
        (await detail.locator("#pension-euro .euro-switch").count()) === 0,
      "in quota non c'è l'interruttore"
    );
  }
);

check(
  run,
  "PEN-20",
  "«Chi si avvicina alla pensione…»: cambiare l'età cambia la serie, gli anni dopo l'ultimo osservato sono previsione Eurostat e la linea lo segna",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 1280, height: 800 });
    await page.locator("#pension-projections > summary").click();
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
    const readout = await readText(scene.locator(".playground-readout"));
    assert.ok(
      (await readText(scene.locator("[data-playground-answer]"))).includes("previsione Eurostat, scenario base"),
      "la risposta sul 2030 dice previsione"
    );
    assert.ok(readout.includes(`Ultimo anno osservato ${lastObserved} da qui in poi: previsione, non dato rilevato`), readout);
    assert.ok((await dashedLines(scene)) > 0, "una linea tratteggiata segna dove comincia la previsione");
    const tip = await hoverYear(scene, lastObserved + 1);
    assert.ok(tip.includes("da qui in poi previsione Eurostat"), tip);
  }
);

check(run, "PEN-21", "?scene=retirement&eta=65&anno=2030 apre il dettaglio delle previsioni sui 65 anni e sul 2030", async ({ open }) => {
  const page = await open("/pensioni?scene=retirement&eta=65&anno=2030", { width: 1280, height: 800 });
  await page.waitForFunction(() => document.querySelector("#pension-projections")?.hasAttribute("open") === true);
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
    assert.ok((await readText(scene.locator("[data-playground-answer]"))).includes(billions(row.total)));
    assert.equal(await scene.locator('[data-stage-value="generalGovernment"]').getAttribute("aria-pressed"), "true");
    assert.equal(await scene.locator("[data-all-years]").getAttribute("aria-label"), "Tutti gli anni, scelto il 2015");
    await page.waitForFunction(() => Math.abs(document.getElementById("pensions-funding")?.getBoundingClientRect().top ?? 9999) < 200);
  }
);

check(run, "PEN-23", "?euro=oggi&scene=spend&anno=2010&da…&a… apre la spesa in euro di oggi sul 2010 con il confronto 2008-2023, in cima", async ({ open }) => {
  const page = await open("/pensioni?euro=oggi&scene=spend&anno=2010&da.pensioni.spend=2008&a.pensioni.spend=2023", { width: 1280, height: 800 });
  const scene = card(page, "spend");
  assert.equal(await euroSwitchChecked(scene.locator(".euro-switch")), "true");
  assert.equal(await sliderOf(scene).getAttribute("aria-valuenow"), "2010");
  const panel = scene.locator(".timeline-compare");
  assert.equal(await panel.isVisible(), true, "il pannello del confronto è aperto");
  const text = await readText(panel);
  assert.ok(text.startsWith("2008 → 2023") && text.includes("Valori già rivalutati a euro"), text);
  assert.equal(await scene.locator("[data-compare-from]").inputValue(), "2008");
  assert.equal(await scene.locator("[data-compare-to]").inputValue(), "2023");
  assert.equal(await page.evaluate(() => window.scrollY), 0, "la prima scheda lascia la pagina in cima");
});

check(run, "PEN-24", "«Condividi» di ogni scheda dà un indirizzo che riapre la stessa scheda sullo stesso anno", async ({ open }) => {
  for (const scene of SCENES) {
    const page = await open("/pensioni", { width: 1280, height: 800, share: "clipboard" });
    if (scene === "retirement") {
      await page.locator("#pension-projections > summary").click();
      await page.waitForFunction(() => document.querySelectorAll("#pensions-retirement .stage-echart svg path").length > 0);
    }
    const target = card(page, scene);
    await pickYear(target, scene === "retirement" ? pensions.coverage.cohortLatestObservedYear - 3 : 2022);
    const chosen = await answerYear(target);
    await target.locator(".playground-share").click();
    const urls = await sharedUrls(page);
    const shared = new URL(must(urls.at(-1), `indirizzo condiviso dalla scheda ${scene}`));
    assert.equal(shared.searchParams.get("scene"), scene, shared.href);
    assert.equal(shared.searchParams.get("anno"), String(chosen), shared.href);
    assert.equal(await readText(target.locator(".playground-share")), "Link copiato");
    const reopened = await open(`${shared.pathname}${shared.search}`, { width: 1280, height: 800 });
    await reopened.waitForFunction(
      expected => document.querySelector(`${expected.id} [data-playground-answer] span`)?.textContent === String(expected.chosen),
      { id: SCENE_CARD[scene], chosen }
    );
    assert.equal(await answerYear(card(reopened, scene)), chosen, `la scheda ${scene} riaperta dal link`);
  }
});

check(run, "PEN-24", "«Condividi» sulla spesa porta anche euro di oggi e confronto, e la pagina nuova li riapre", async ({ open }) => {
  const page = await open("/pensioni", { width: 1280, height: 800, share: "clipboard" });
  const scene = card(page, "spend");
  await toggleEuroSwitch(scene.locator(".euro-switch"));
  await pickYear(scene, 2021);
  await compareYears(scene, 2008, 2023);
  await scene.locator(".playground-share").click();
  const shared = new URL(must((await sharedUrls(page)).at(-1), "indirizzo condiviso"));
  assert.equal(shared.searchParams.get("euro"), "oggi");
  assert.equal(shared.searchParams.get("anno"), "2021");
  assert.equal(shared.searchParams.get("da.pensioni.spend"), "2008");
  assert.equal(shared.searchParams.get("a.pensioni.spend"), "2023");
  const reopened = await open(`${shared.pathname}${shared.search}`, { width: 1280, height: 800 });
  const again = card(reopened, "spend");
  assert.equal(await euroSwitchChecked(again.locator(".euro-switch")), "true");
  assert.equal(await sliderOf(again).getAttribute("aria-valuenow"), "2021");
  assert.ok((await readText(again.locator(".timeline-compare"))).startsWith("2008 → 2023"));
});

check(run, "PEN-25", "le schede che contano persone non hanno il commutatore «Come pubblicato / Rivalutato a oggi»", async ({ open }) => {
  const page = await open("/pensioni");
  for (const scene of ["workers", "pensioners"] as const) assert.equal(await card(page, scene).locator(".euro-switch").count(), 0, `scheda ${scene}`);
  await page.locator("#pension-projections > summary").click();
  assert.equal(await card(page, "retirement").locator(".euro-switch").count(), 0, "scheda delle previsioni");
  assert.equal(await card(page, "spend").locator(".euro-switch").count(), 1, "la scheda della spesa ce l'ha");
});

toConfirm(run, "PEN-25", "le schede che contano persone dicono con una riga che l'inflazione non le cambia", async ({ open, observe }) => {
  const page = await open("/pensioni");
  await page.locator("#pension-projections > summary").click();
  for (const scene of ["workers", "pensioners", "retirement"] as const) {
    const note = await readText(card(page, scene).locator(".euro-note"));
    observe(`riga della scheda ${scene}`, note);
    assert.ok(note.includes("l’inflazione non la cambia"), note);
  }
});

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
  const text = await allText(card(page, "pensioners"));
  assert.ok(text.includes("non ne spiega il motivo") || text.includes("la linea tratteggiata la mostra"), "la nota dice che il motivo non è dato");
  assert.ok(
    !/riforma|Fornero|Quota 100|pensionamenti anticipati|a causa d|dovut[oai] a|per effetto d/i.test(text),
    `una causa inventata: ${/.{30}(riforma|Fornero|Quota 100|pensionamenti anticipati|a causa d|dovut[oai] a|per effetto d).{30}/i.exec(text)?.[0] ?? ""}`
  );
});

check(run, "PEN-28", "il rapporto occupati/pensionati ha sempre due decimali, il 2025 è un buco e la linea non va nel futuro", async ({ open }) => {
  const page = await open("/pensioni");
  const scene = card(page, "workers");
  const text = await readText(scene);
  const counts = [...text.matchAll(/(\d+(?:,\d+)?)\s*occupati per ogni pensionato/g)].map(match => must(match[1], "cifra del rapporto"));
  assert.ok(counts.length > 0);
  for (const figure of counts) assert.match(figure, /^\d+,\d{2}$/, `«${figure} occupati per ogni pensionato» non ha due decimali`);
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

check(
  run,
  "PEN-30",
  "nell'indirizzo non finiscono i valori di partenza: al caricamento, dopo aver aperto i dettagli, nel link EN e dopo il cambio tema",
  async ({ open }) => {
    const page = await open("/pensioni", { width: 1280, height: 800 });
    assert.equal(new URL(page.url()).search, "", "al caricamento");
    await page.locator("#pension-state-detail > summary").click();
    await page.locator("#pension-projections > summary").click();
    await settle(page);
    assert.equal(new URL(page.url()).search, "", "dopo aver aperto i due dettagli");
    const link = await page.locator('.lang-toggle a[hreflang="en"]').getAttribute("href");
    assert.equal(new URL(must(link, "link EN"), page.url()).search, "", "il link dell'altra lingua non porta niente");
    const scene = card(page, "funding");
    await scene.locator('[data-stage-value="generalGovernment"]').click();
    const chosen = new URL(page.url()).searchParams;
    assert.equal(chosen.get("voce"), "generalGovernment");
    assert.equal(chosen.get("anno"), null, "l'anno non scelto resta fuori");
    assert.equal(chosen.get("euro"), null);
    await page.locator("button[data-theme-toggle]:visible").first().click();
    await settle(page);
    assert.equal(new URL(page.url()).searchParams.get("voce"), "generalGovernment", "il cambio di tema non toglie la scelta");
  }
);

// ─── /lavoro, /crescita, /pressione-fiscale: i governi, le fasce, le tessere ─────────────────

type ComeVaPath = "/lavoro" | "/crescita" | "/pressione-fiscale";

const GOVERNMENTS: readonly Government[] = comeVa.governments;
const CURRENT: Government = must(GOVERNMENTS.at(-1), "governo in carica");
const LABOUR_PERIODS: readonly Period[] = comeVa.labour.quarters.map(quarterPeriod);
const GDP_PERIODS: readonly Period[] = comeVa.gdp.quarters.map(quarterPeriod);
const TAX_PERIODS: readonly Period[] = comeVa.taxes.years.map(yearPeriod);

function governmentNamed(name: string): Government {
  return must(
    GOVERNMENTS.find(item => item.name === name),
    `governo ${name}`
  );
}

function spanOf(periods: readonly Period[], government: Government): GovernmentSpan {
  return must(governmentSpan(GOVERNMENTS, periods, government), `tratto del governo ${government.name}`);
}

function periodText(period: Period, lang: Lang): string {
  return period.quarter === null ? String(period.year) : `${lang === "it" ? "T" : "Q"}${period.quarter} ${period.year}`;
}

// «T3 2022» spiegato la prima volta, nella frase d'apertura: «T3 2022 (il terzo trimestre, da
// luglio a settembre)». Gli anni restano come sono.
const QUARTER_GLOSS: Readonly<Record<number, string>> = {
  1: "il primo trimestre, da gennaio a marzo",
  2: "il secondo trimestre, da aprile a giugno",
  3: "il terzo trimestre, da luglio a settembre",
  4: "il quarto trimestre, da ottobre a dicembre"
};

function glossedPeriod(period: Period): string {
  return period.quarter === null ? periodText(period, "it") : `${periodText(period, "it")} (${must(QUARTER_GLOSS[period.quarter], "trimestre")})`;
}

function signText(value: number): string {
  return value > 0 ? "+" : value < 0 ? MINUS : "±";
}

type LabourKey = "employed" | "unemployed" | "inactive";
const LABOUR_NAMES: Readonly<Record<LabourKey, string>> = { employed: "Occupati", unemployed: "Disoccupati", inactive: "Inattivi" };
const LABOUR_KEYS: readonly LabourKey[] = ["employed", "unemployed", "inactive"];

function labourDelta(key: LabourKey, span: GovernmentSpan): { readonly base: number; readonly delta: number } {
  const series = comeVa.labour[key];
  const base = must(series[span.base], `${key} al punto zero`);
  return { base, delta: must(series[span.end], `${key} all'ultimo trimestre`) - base };
}

// Le migliaia di persone dette come le dice la pagina: «1,1 mln», «560 mila», in inglese «1.1 million».
function peopleText(value: number, lang: Lang): string {
  const format = FORMATS[lang];
  const abs = Math.abs(value);
  if (abs >= 1000) return `${format.one.format(abs / 1000)}${NBSP}${lang === "it" ? "mln" : "million"}`;
  return `${format.whole.format(abs)}${NBSP}${lang === "it" ? "mila" : "thousand"}`;
}

// La frase d'apertura in inglese come la scrive il modello del sito (src/site/come-va-model.ts,
// la stessa funzione che scrive l'HTML e lo riscrive nel browser) con la tabella di en.ts: la
// risposta e il confronto con la UE-27, come si leggono uno dopo l'altro.
const TRANSLATE_EN = translator(EN);

function englishLead(lead: Lead | null): string {
  const found = must(lead, "frase d'apertura inglese");
  // Dalla #45 il modello separa l'attacco (governo e periodo) dalla risposta: la frase è intro, risposta, resto.
  return norm(`${found.intro} ${found.answer} ${found.more}`);
}

// La frase italiana di /lavoro ricostruita qui, sul modello scritto in docs/comportamento-atteso.md.
function labourLeadText(government: Government): string {
  const span = spanOf(LABOUR_PERIODS, government);
  const say = (key: LabourKey, fixed: string): string => {
    const { delta } = labourDelta(key, span);
    return delta > 0 ? `${peopleText(delta, "it")} in più` : delta < 0 ? `${peopleText(delta, "it")} in meno` : fixed;
  };
  const from = glossedPeriod(must(LABOUR_PERIODS[span.base], "punto zero"));
  const to = periodText(must(LABOUR_PERIODS[span.end], "ultimo trimestre"), "it");
  return norm(
    `Con il governo ${government.name}, dal ${from} al ${to}, gli occupati sono ${say("employed", "rimasti fermi")}, i disoccupati ${say("unemployed", "fermi")} e gli inattivi ${say("inactive", "fermi")}.`
  );
}

// Le cifre che la frase inglese di /lavoro deve contenere, calcolate qui sullo snapshot.
function labourLeadEnglishTokens(government: Government): readonly string[] {
  const span = spanOf(LABOUR_PERIODS, government);
  return [
    periodText(must(LABOUR_PERIODS[span.base], "punto zero"), "en"),
    periodText(must(LABOUR_PERIODS[span.end], "ultimo trimestre"), "en"),
    ...LABOUR_KEYS.map(key => norm(peopleText(labourDelta(key, span).delta, "en")))
  ];
}

// Le cifre della scheda di /lavoro (D26): gli occupati sono la risposta in testa, disoccupati e
// inattivi le cifre di contorno sotto il grafico. Ognuna con la variazione in percentuale.
function labourFigures(government: Government): readonly string[] {
  const span = spanOf(LABOUR_PERIODS, government);
  const when = `dal ${periodText(must(LABOUR_PERIODS[span.base], "punto zero"), "it")} al ${periodText(must(LABOUR_PERIODS[span.end], "ultimo trimestre"), "it")}`;
  return LABOUR_KEYS.map(key => {
    const { base, delta } = labourDelta(key, span);
    const percent = base > 0 ? `${signText(delta)}${FORMATS.it.one.format(Math.abs((delta / base) * 100))}% · ` : "";
    const label = key === "employed" ? `Occupati durante il governo ${government.name}, ${when}` : LABOUR_NAMES[key];
    return norm(`${label} ${signText(delta)}${peopleText(delta, "it")} ${percent}calcolo del portale sui livelli di Eurostat`);
  });
}

function gdpChange(geo: string, span: GovernmentSpan): GdpChange | null {
  const values = must(comeVa.gdp.series[geo], `serie del PIL ${geo}`);
  const end = lastObservedIndex(values, span.end);
  const base = values[span.base];
  return end >= 0 && base !== null && base !== undefined ? { value: (must(values[end], `PIL ${geo}`) / base - 1) * 100, end } : null;
}

interface GdpChange {
  readonly value: number;
  readonly end: number;
}

// L'articolo segue la pronuncia del numero: «dello 0,9%», «dell'8%», «del 12%»; così «dal/dall'/dallo»
// e «al/all'/allo».
function articleKind(value: number): 0 | 1 | 2 {
  const n = Math.floor(Math.abs(value));
  if (n === 0) return 0;
  return n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) ? 1 : 2;
}

function withArticle(value: number, forms: readonly [string, string, string]): string {
  return `${forms[articleKind(value)]}${FORMATS.it.one.format(value)}%`;
}

function grew(value: number, feminine: boolean): string {
  const amount = withArticle(Math.abs(value), ["dello ", "dell’", "del "]);
  if (value > 0) return `è cresciut${feminine ? "a" : "o"} ${amount}`;
  if (value < 0) return `è calat${feminine ? "a" : "o"} ${amount}`;
  return feminine ? "è rimasta ferma" : "è rimasto fermo";
}

function gdpLeadText(government: Government): string {
  const span = spanOf(GDP_PERIODS, government);
  const italy = must(gdpChange("IT", span), "PIL italiano");
  const europe = gdpChange("EU27_2020", span);
  const range = `dal ${glossedPeriod(must(GDP_PERIODS[span.base], "punto zero"))} al ${periodText(must(GDP_PERIODS[italy.end], "ultimo periodo"), "it")}`;
  const sentence = `${range}, con il governo ${government.name}, il PIL italiano ${grew(italy.value, false)}.`;
  // Se la serie europea finisce in un altro trimestre la frase lo dice, invece di «Nello stesso periodo».
  const more =
    europe === null
      ? ""
      : europe.end === italy.end
        ? ` Nello stesso periodo la media UE-27 ${grew(europe.value, true)}.`
        : ` La media UE-27, fino al ${periodText(must(GDP_PERIODS[europe.end], "ultimo periodo UE"), "it")}, ${grew(europe.value, true)}.`;
  return norm(`${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}${more}`);
}

// Le cifre della scheda di /crescita: l'Italia è la risposta, la UE-27 la cifra di contorno.
function gdpFigures(government: Government): readonly string[] {
  const span = spanOf(GDP_PERIODS, government);
  const base = periodText(must(GDP_PERIODS[span.base], "punto zero"), "it");
  const range = (end: number): string => `dal ${base} al ${periodText(must(GDP_PERIODS[end], "ultimo periodo"), "it")}`;
  const figure = (value: number): string => `${signText(value)}${FORMATS.it.one.format(Math.abs(value))}%`;
  const italy = gdpChange("IT", span);
  const europe = gdpChange("EU27_2020", span);
  return [
    ...(italy === null
      ? []
      : [
          norm(
            `Italia, durante il governo ${government.name}, ${range(italy.end)} ${figure(italy.value)} variazione del PIL: calcolo del portale sull’indice di Eurostat`
          )
        ]),
    ...(europe === null ? [] : [norm(`UE-27, stesso calcolo ${figure(europe.value)} ${range(europe.end)}`)])
  ];
}

interface TaxChange {
  readonly from: number;
  readonly to: number;
  readonly end: number;
}

function taxChange(geo: string, span: GovernmentSpan): TaxChange | null {
  const values = must(comeVa.taxes.series[geo], `serie delle tasse ${geo}`);
  const end = lastObservedIndex(values, span.end);
  const base = values[span.base];
  return end >= span.base && base !== null && base !== undefined ? { from: base, to: must(values[end], `tasse ${geo}`), end } : null;
}

// «dal 41,7% del 2022 al 43,1% del 2025»: gli anni di ogni paese, ognuno fino al suo ultimo dato.
function taxRange(change: TaxChange, span: GovernmentSpan): string {
  const year = (index: number): number => must(TAX_PERIODS[index], "anno").year;
  return `${withArticle(change.from, ["dallo ", "dall’", "dal "])} del ${year(span.base)} ${withArticle(change.to, ["allo ", "all’", "al "])} del ${year(change.end)}`;
}

// «punti percentuali» la prima volta (D36), nella frase in testa alla pagina; nelle cifre «punti».
function taxLeadText(government: Government): string {
  const span = spanOf(TAX_PERIODS, government);
  const italy = must(taxChange("IT", span), "pressione fiscale italiana");
  const europe = taxChange("EU27_2020", span);
  const diff = italy.to - italy.from;
  const amount = FORMATS.it.one.format(Math.abs(diff));
  const move = diff > 0 ? `${amount}${NBSP}punti percentuali in più` : diff < 0 ? `${amount}${NBSP}punti percentuali in meno` : "invariata";
  const first = `Con il governo ${government.name} la pressione fiscale è passata ${taxRange(italy, span)}: ${move}.`;
  const second = europe === null ? "" : ` Nella UE-27 è passata ${taxRange(europe, span)}.`;
  return norm(`${first}${second}`);
}

// Le cifre della scheda di /pressione-fiscale: la differenza in punti, con i due anni di ogni paese.
function taxFigures(government: Government): readonly string[] {
  const span = spanOf(TAX_PERIODS, government);
  return [["IT", `Italia, durante il governo ${government.name}`] as const, ["EU27_2020", "UE-27"] as const].flatMap(([geo, label]) => {
    const change = taxChange(geo, span);
    if (change === null) return [];
    const diff = change.to - change.from;
    const move = diff === 0 ? "invariata" : `${signText(diff)}${FORMATS.it.one.format(Math.abs(diff))} punti`;
    const note = geo === "IT" ? " · differenza calcolata dal portale" : "";
    return [norm(`${label} ${move} ${taxRange(change, span)}${note}`)];
  });
}

interface PageSpec {
  readonly path: ComeVaPath;
  readonly h1: string;
  readonly title: string;
  readonly periods: readonly Period[];
  readonly tableCaption: string;
  readonly tableSummary: string;
  readonly datasets: readonly string[];
  // Il nome della fonte nel piede della scheda («Fonte: …»), fuori da «Metodo e limiti».
  readonly source: string;
  // Le frasi che «Metodo e limiti» deve dire.
  readonly method: readonly string[];
}

const LAVORO: Readonly<PageSpec> = {
  path: "/lavoro",
  h1: "Come cambia il lavoro in Italia?",
  title: "Quante persone lavorano, cercano lavoro o non lo cercano?",
  periods: LABOUR_PERIODS,
  tableCaption: "Migliaia di persone, per trimestre. Il governo di ogni trimestre è un’attribuzione del portale.",
  tableSummary: `Apri tutti i valori (${LABOUR_PERIODS.length} trimestri, dal ${must(LABOUR_PERIODS[0], "primo trimestre").year})`,
  datasets: ["employed", "unemployed", "inactive"],
  source: "Eurostat, indagine sulle forze di lavoro",
  method: [
    "Le variazioni “durante il governo” sono calcolate dal portale come differenza tra l’ultimo trimestre attribuito al governo e l’ultimo trimestre concluso prima del suo insediamento."
  ]
};

const CRESCITA: Readonly<PageSpec> = {
  path: "/crescita",
  h1: "Cresciamo quanto gli altri?",
  title: "Quanto è cresciuto il PIL dal 2000?",
  periods: GDP_PERIODS,
  tableCaption: "PIL a prezzi costanti, indice 2015 = 100. Il governo di ogni periodo è un’attribuzione del portale.",
  tableSummary: `Apri tutti i valori (${GDP_PERIODS.length} trimestri, dal ${must(GDP_PERIODS[0], "primo trimestre").year})`,
  datasets: ["gdp"],
  source: "Eurostat, conti nazionali trimestrali",
  method: ["La percentuale accanto al governo è calcolata dal portale"]
};

const FISCO: Readonly<PageSpec> = {
  path: "/pressione-fiscale",
  h1: "Quanto pesano tasse e contributi sul PIL?",
  title: "Com’è cambiata la pressione fiscale dal 1995?",
  periods: TAX_PERIODS,
  tableCaption: "Pressione fiscale, % del PIL. Il governo di ogni periodo è un’attribuzione del portale.",
  tableSummary: `Apri tutti i valori (${TAX_PERIODS.length} anni, dal ${must(TAX_PERIODS[0], "primo anno").year})`,
  datasets: ["taxes"],
  source: "Eurostat, entrate fiscali e contributive delle amministrazioni pubbliche",
  method: [
    "I due valori accanto al governo sono l’ultimo anno concluso prima dell’insediamento e l’ultimo anno attribuito al governo; la differenza in punti la calcola il portale."
  ]
};

// ─── Comandi e misure delle tre pagine ───────────────────────────────────────────────────────

interface BandBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

// Le fasce del grafico dipinte con il colore di una variabile del foglio di stile (--band-selected,
// --band-alt): l'SVG di ECharts le scrive come fill="rgb(r,g,b)" e fill-opacity.
async function bandBoxes(page: Page, variable: "--band-selected" | "--band-alt"): Promise<readonly BandBox[]> {
  return page.evaluate(name => {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
    const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/.exec(raw);
    if (match === null) return [];
    const fill = `rgb(${match.slice(1, 4).join(",")})`;
    const opacity = Number(match[4] ?? "1");
    return [...document.querySelectorAll("[data-chart] svg path")]
      .filter(
        path => (path.getAttribute("fill") ?? "").replace(/\s/g, "") === fill && Math.abs(Number(path.getAttribute("fill-opacity") ?? "1") - opacity) < 0.001
      )
      .map(path => {
        const rect = path.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      });
  }, variable);
}

// Un solo pannello (il più alto) quando il grafico ne ha tre impilati: /lavoro nella vista «Quante persone».
function topPanel(boxes: readonly BandBox[]): readonly BandBox[] {
  const top = Math.min(...boxes.map(box => box.top));
  return boxes.filter(box => Math.abs(box.top - top) < 2);
}

async function chooseGovernment(page: Page, government: Government): Promise<void> {
  await page.locator("select[data-government]").selectOption(government.id);
  await settle(page);
}

async function highlightedRows(page: Page): Promise<readonly string[]> {
  return page.locator("[data-table] tr.is-highlight td:nth-child(2)").allTextContents();
}

async function leadText(page: Page): Promise<string> {
  return readText(page.locator("[data-come-va-lead]"));
}

// Le cifre della scheda (D26): la risposta in testa e le cifre di contorno sotto il grafico, in ordine.
async function figuresText(page: Page): Promise<readonly string[]> {
  const tiles = await page.locator("[data-answer] > div, [data-values] > div").all();
  return Promise.all(tiles.map(tile => readText(tile)));
}

interface Geometry {
  readonly top: number;
  readonly bottom: number;
}

// La glossa di /crescita e /pressione-fiscale: il paragrafo nella testa della scheda, sotto la risposta.
const GLOSS = "#come-va .playground-head p";

// Dove stanno, nella pagina, gli elementi che ordinano la prima schermata: la frase, la risposta della
// scheda, la glossa sotto la risposta (il paragrafo della testa con un collegamento al vocabolario),
// il grafico e le cifre di contorno.
async function layoutOf(page: Page): Promise<{
  readonly lead: Geometry;
  readonly answer: Geometry;
  readonly note: Geometry | null;
  readonly values: Geometry;
  readonly chart: Geometry;
}> {
  return page.evaluate(gloss => {
    const geometry = (node: Element | null): { top: number; bottom: number } => {
      const rect = (node ?? document.body).getBoundingClientRect();
      return { top: Math.round(rect.top + window.scrollY), bottom: Math.round(rect.bottom + window.scrollY) };
    };
    const note = [...document.querySelectorAll(gloss)].find(item => item.querySelector("a.term-link") !== null) ?? null;
    return {
      lead: geometry(document.querySelector("[data-come-va-lead]")),
      answer: geometry(document.querySelector("[data-answer]")),
      note: note === null ? null : geometry(note),
      values: geometry(document.querySelector("[data-values]")),
      chart: geometry(document.querySelector("[data-chart]"))
    };
  }, GLOSS);
}

// I comandi di <main> che stanno sopra il grafico (e non ne fanno parte).
async function controlsAboveChart(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => {
    const chart = document.querySelector("[data-chart]");
    const chartTop = chart?.getBoundingClientRect().top ?? 0;
    return [...document.querySelectorAll('main :is(button, select, input:not([type="hidden"]), summary, [role="slider"])')]
      .filter(element => !(chart?.contains(element) ?? false) && element.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .filter(element => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top < chartTop - 1;
      })
      .map(element => `${element.tagName.toLowerCase()} «${element.textContent.trim().slice(0, 30)}»`);
  });
}

// «Apri tutti i valori»: la tabella scorre dentro il suo riquadro, la didascalia sta sopra e intera.
async function checkValuesTable(page: Page, spec: PageSpec, caption: string): Promise<void> {
  const details = page.locator("details.europe-history-details");
  assert.equal(await readText(details.locator("summary")), spec.tableSummary);
  assert.equal(await details.evaluate(node => node instanceof HTMLDetailsElement && node.open), false, "la tabella parte chiusa");
  await details.locator("summary").click();
  await settle(page);
  const measure = await details.evaluate(node => {
    const box = node.querySelector(".europe-table-scroll");
    const label = node.querySelector(".scroll-table-caption");
    if (!(box instanceof HTMLElement) || !(label instanceof HTMLElement)) return null;
    const boxRect = box.getBoundingClientRect();
    const labelRect = label.getBoundingClientRect();
    return {
      caption: label.innerText.replace(/\s+/g, " ").trim(),
      rows: box.querySelectorAll("tbody tr").length,
      scrolls: getComputedStyle(box).overflowY !== "visible" && box.scrollHeight > box.clientHeight,
      labelAbove: labelRect.bottom <= boxRect.top + 1,
      labelClipped: label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1,
      labelInside: labelRect.left >= 0 && labelRect.right <= window.innerWidth + 0.5,
      boxInside: boxRect.left >= 0 && boxRect.right <= window.innerWidth + 0.5
    };
  });
  const found = must(measure, "tabella dei valori");
  assert.equal(norm(found.caption), caption, "didascalia");
  assert.equal(found.rows, spec.periods.length, "una riga per periodo");
  assert.ok(found.scrolls, "la tabella scorre dentro il suo riquadro");
  assert.ok(found.labelAbove, "la didascalia sta sopra la tabella");
  assert.ok(!found.labelClipped, "la didascalia non è tagliata");
  assert.ok(found.labelInside && found.boxInside, "didascalia e tabella stanno nella larghezza della finestra");
}

// Cifre staccate dalla loro unità («324» a fine riga e «mila» a capo) o scritte con lo spazio normale.
async function brokenFigures(page: Page): Promise<{ readonly found: number; readonly broken: readonly string[] }> {
  return page.evaluate(() => {
    const broken: string[] = [];
    let found = 0;
    for (const root of document.querySelectorAll("[data-come-va-lead], [data-answer], [data-values]")) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        for (const match of (node.textContent ?? "").matchAll(/\d[ \xa0](mila|mln)/g)) {
          found += 1;
          const start = match.index;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + match[0].length);
          const lines = new Set([...range.getClientRects()].map(rect => Math.round(rect.top)));
          if (lines.size > 1 || match[0].includes(" ")) broken.push(`«${match[0]}» (${lines.size} righe)`);
        }
      }
    }
    return { found, broken };
  });
}

// «Metodo e limiti» nel piede della scheda condivisa (D36): parte chiuso e si apre col suo sommario.
async function openMethod(page: Page): Promise<Locator> {
  const method = page.locator("#come-va details.card-method");
  assert.equal(await readText(method.locator("summary")), "Metodo e limiti");
  assert.equal(await method.evaluate(node => node instanceof HTMLDetailsElement && node.open), false, "«Metodo e limiti» parte chiuso");
  await method.locator("summary").click();
  await settle(page);
  return method;
}

// Il piede della scheda fuori da «Metodo e limiti»: «Fonte: …» con il collegamento alla prima serie.
async function checkSourceLine(page: Page, spec: PageSpec): Promise<void> {
  const foot = page.locator("#come-va .playground-foot");
  const text = await readText(foot);
  assert.ok(text.includes(`Fonte: ${spec.source}`), text);
  const dataset = must(
    comeVa.source.datasets.find(item => item.id === spec.datasets[0]),
    `dataset ${String(spec.datasets[0])}`
  );
  assert.equal(await readText(foot.locator(`:scope > p a[href="${dataset.apiUrl}"]`)), "apri la serie ↗");
}

// La linea di un paese nel grafico: i tratti con il colore della sua pastiglia (--chip).
async function lineCount(page: Page, geo: string): Promise<number> {
  const chip = page.locator(`[data-legend] [data-toggle-geo="${geo}"]`);
  const color = (await chip.evaluate(node => getComputedStyle(node).getPropertyValue("--chip"))).trim().toLowerCase();
  return page
    .locator("[data-chart] svg path")
    .evaluateAll(
      (paths, wanted) => paths.filter(path => (path.getAttribute("stroke") ?? "").toLowerCase() === wanted && path.getAttribute("fill") === "none").length,
      color
    );
}

async function openPicker(page: Page): Promise<void> {
  await page.locator("details.europe-country-picker summary").click();
  await settle(page);
}

// ─── LAV ─────────────────────────────────────────────────────────────────────────────────────

check(run, "LAV-01", "l'h1 è «Come cambia il lavoro in Italia?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open("/lavoro", { theme }));
    assert.equal(italian.h1, LAVORO.h1);
    const english = await firstScreen(await open("/lavoro", { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "LAV-02",
  "la prima frase dice, per il governo in carica e fino all'ultimo trimestre, di quanto sono cambiati occupati, disoccupati e inattivi",
  async ({ open }) => {
    for (const theme of THEMES) {
      const page = await open("/lavoro", { theme });
      assert.equal(await leadText(page), labourLeadText(CURRENT));
    }
    const lastQuarter = periodText(must(LABOUR_PERIODS.at(-1), "ultimo trimestre"), "it");
    assert.ok(labourLeadText(CURRENT).includes(`al ${lastQuarter},`), "la frase arriva all'ultimo trimestre pubblicato");
    const english = await leadText(await open("/lavoro", { lang: "en" }));
    for (const token of labourLeadEnglishTokens(CURRENT)) assert.ok(english.includes(token), `«${token}» in «${english}»`);
    assert.ok(english.includes(`${CURRENT.name} government`), english);
    assert.equal(english, englishLead(labourLead(TRANSLATE_EN, "en-GB", comeVa, CURRENT.id)));
  }
);

check(
  run,
  "LAV-03",
  "a 390×844 nessun comando: la frase, la risposta sugli occupati e il grafico coi nomi dei pannelli; le altre cifre e i comandi vengono dopo",
  async ({ open }) => {
    const page = await open("/lavoro", { width: 390, height: 844 });
    await scrollToTop(page);
    assert.deepEqual(await controlsInFirstScreen(page), []);
    // La scheda condivisa (D26): testa con la domanda e la risposta, poi il grafico, poi le cifre di contorno.
    const layout = await layoutOf(page);
    assert.ok(
      layout.lead.bottom <= layout.answer.top && layout.answer.bottom <= layout.chart.top && layout.chart.bottom <= layout.values.top,
      JSON.stringify(layout)
    );
    assert.ok(layout.chart.top < 844 - 100, `il grafico parte a ${layout.chart.top} px (misurato nella #37: 558)`);
    assert.ok(Math.abs(layout.chart.top - 558) <= 70, `il grafico parte a ${layout.chart.top} px, nella #37 a 558`);
    assert.deepEqual(await figuresText(page), labourFigures(CURRENT));
    assert.deepEqual(await controlsAboveChart(page), []);
    // Nessuna legenda a colori: ogni pannello porta il suo nome, scritto nel grafico.
    const names = await page.locator("[data-chart] svg text").allTextContents();
    for (const name of Object.values(LABOUR_NAMES)) {
      assert.ok(
        names.some(text => text.startsWith(name)),
        `il pannello «${name}» ha il suo nome: ${names.join(" | ")}`
      );
    }
    assert.ok((await page.locator("[data-chart] svg path").count()) > 0, "il grafico è disegnato");
    assert.equal(
      await page
        .locator("[data-view]")
        .first()
        .evaluate(node => node.getBoundingClientRect().top > window.innerHeight),
      true,
      "i comandi stanno dopo il grafico"
    );
  }
);

check(run, "LAV-04", "il titolo della scheda dice che cosa mostra il grafico, e «occupati» porta al vocabolario", async ({ open }) => {
  const page = await open("/lavoro");
  assert.equal(await readText(page.locator("#come-va-title")), LAVORO.title);
  assert.notEqual(LAVORO.title, LAVORO.h1);
  // Il collegamento sta in «Metodo e limiti» (D36): si apre il dettaglio, poi lo si tocca.
  const method = await openMethod(page);
  const link = method.locator('a.term-link[href="/vocabolario#occupati"]');
  assert.equal(await link.count(), 1, "il collegamento al vocabolario");
  await link.click();
  await page.waitForURL(url => url.pathname === "/vocabolario" && url.hash === "#occupati");
  assert.ok((await page.locator("#occupati").count()) > 0, "la parola «occupati» esiste nel vocabolario");
});

// LAV-04 non è più da confermare: il documento dice dove sta il collegamento (in «Metodo e limiti»).
check(run, "LAV-04", "«occupati» porta al vocabolario da «Metodo e limiti», nel piede della scheda", async ({ open }) => {
  const page = await open("/lavoro");
  const host = await page
    .locator('a.term-link[href="/vocabolario#occupati"]')
    .first()
    .evaluate(node => node.closest("details")?.querySelector("summary")?.textContent.trim() ?? "");
  assert.equal(host, "Metodo e limiti", "il dettaglio che porta il collegamento");
});

check(
  run,
  "LAV-05",
  "«Dall'inizio di ogni governo» mostra le differenze dal punto zero, «Quante persone» torna ai livelli, la pillola scelta è premuta",
  async ({ open }) => {
    const page = await open("/lavoro", { width: 1280, height: 800 });
    const levels = page.locator('[data-view="levels"]');
    const delta = page.locator('[data-view="delta"]');
    assert.equal(await levels.getAttribute("aria-pressed"), "true");
    assert.equal(await delta.getAttribute("aria-pressed"), "false");
    const levelsLabel = await page.locator("[data-chart]").getAttribute("aria-label");
    assert.equal(topPanel(await bandBoxes(page, "--band-selected")).length, 1);
    assert.equal((await bandBoxes(page, "--band-selected")).length, 3, "tre pannelli impilati nei livelli");
    assert.ok((await readText(page.locator("[data-note]"))).startsWith("Tre scale diverse"));
    await delta.click();
    await settle(page);
    assert.equal(await delta.getAttribute("aria-pressed"), "true");
    assert.equal(await levels.getAttribute("aria-pressed"), "false");
    const deltaLabel = must(await page.locator("[data-chart]").getAttribute("aria-label"), "etichetta del grafico");
    assert.notEqual(deltaLabel, levelsLabel);
    assert.ok(deltaLabel.includes("persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento"), deltaLabel);
    assert.equal((await bandBoxes(page, "--band-selected")).length, 1, "un pannello solo nelle differenze");
    assert.ok((await readText(page.locator("[data-note]"))).startsWith("Ogni governo riparte da zero"));
    const firstRow = await allText(page.locator("[data-table] tbody tr").first());
    assert.ok(/[+−]\d/.test(firstRow), `la tabella segue la vista: ${firstRow}`);
    await levels.click();
    await settle(page);
    assert.equal(await levels.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("[data-chart]").getAttribute("aria-label"), levelsLabel);
    assert.equal((await bandBoxes(page, "--band-selected")).length, 3);
  }
);

check(run, "LAV-06", "«Evidenzia un governo» sposta la fascia evidenziata sul governo scelto e le righe evidenziate della tabella", async ({ open }) => {
  const page = await open("/lavoro", { width: 1280, height: 800 });
  const monti = governmentNamed("Monti");
  assert.equal(await page.locator("select[data-government]").inputValue(), CURRENT.id);
  assert.deepEqual([...new Set(await highlightedRows(page))], [CURRENT.name]);
  const before = must(topPanel(await bandBoxes(page, "--band-selected"))[0], "fascia del governo in carica");
  await chooseGovernment(page, monti);
  const after = topPanel(await bandBoxes(page, "--band-selected"));
  assert.equal(after.length, 1, "una fascia sola è evidenziata");
  assert.ok(must(after[0], "fascia di Monti").left < before.left - 50, "la fascia si è spostata a sinistra, su Monti");
  assert.deepEqual([...new Set(await highlightedRows(page))], ["Monti"]);
  assert.equal(await page.locator("select[data-government]").inputValue(), monti.id);
});

toConfirm(run, "LAV-06", "cifre della scheda e frase in cima passano alle variazioni del governo scelto", async ({ open, observe }) => {
  const page = await open("/lavoro");
  const monti = governmentNamed("Monti");
  await chooseGovernment(page, monti);
  observe("frase", await leadText(page));
  observe("cifre", [...(await figuresText(page))]);
  assert.equal(await leadText(page), labourLeadText(monti));
  assert.deepEqual(await figuresText(page), labourFigures(monti));
  assert.ok((await readText(page.locator("[data-answer]"))).includes(`governo ${monti.name}`));
});

toConfirm(run, "LAV-07", "toccare una fascia del grafico evidenzia quel governo", async ({ open, observe }) => {
  const page = await open("/lavoro", { width: 1280, height: 800 });
  await page.locator("[data-chart]").scrollIntoViewIfNeeded();
  const alt = [...topPanel(await bandBoxes(page, "--band-alt"))].sort((a, b) => b.right - b.left - (a.right - a.left));
  const band = must(alt[0], "una fascia non evidenziata");
  const x = (band.left + band.right) / 2;
  await page.mouse.click(x, (band.top + band.bottom) / 2);
  await settle(page);
  const chosen = await page.locator("select[data-government]").inputValue();
  observe("governo scelto dopo il tocco", chosen);
  assert.notEqual(chosen, CURRENT.id);
  const selected = topPanel(await bandBoxes(page, "--band-selected"));
  assert.ok(
    selected.some(box => box.left <= x && x <= box.right),
    "la fascia evidenziata è quella toccata"
  );
});

check(run, "LAV-08", "«Apri tutti i valori»: la tabella scorre nel suo riquadro, la didascalia sta sopra e intera, anche a 390 px", async ({ open }) => {
  for (const width of [390, 1280]) {
    const page = await open("/lavoro", { width, height: width === 390 ? 844 : 800 });
    await checkValuesTable(page, LAVORO, LAVORO.tableCaption);
    const overflow = await horizontalOverflow(page);
    assert.equal(overflow.overflows, false, `a ${width} px la pagina scorre di lato: ${overflow.offenders.join("; ")}`);
  }
});

check(
  run,
  "LAV-09",
  "«Metodo e limiti»: le serie Eurostat col loro codice, il metodo detto calcolo del portale, la cronologia ufficiale dei governi; la fonte nel piede",
  async ({ open }) => {
    const page = await open("/lavoro");
    await checkSourceLine(page, LAVORO);
    const method = await openMethod(page);
    const text = await allText(method);
    for (const phrase of LAVORO.method) assert.ok(text.includes(phrase), `manca «${phrase}»`);
    assert.ok(text.includes("Ogni periodo è assegnato al governo rimasto in carica per più giorni al suo interno"), text);
    for (const id of LAVORO.datasets) {
      const dataset = must(
        comeVa.source.datasets.find(item => item.id === id),
        `dataset ${id}`
      );
      const link = method.locator(`a[href="${dataset.apiUrl}"]`);
      assert.equal(await link.count(), 1, `collegamento alla serie ${dataset.code}`);
      assert.equal(await readText(link), dataset.code);
    }
    const governments = method.locator(`a[href="${must(comeVa.source.governments[0], "cronologia dei governi")}"]`);
    assert.equal(await readText(governments), "cronologia ufficiale ↗");
  }
);

check(run, "LAV-10", "a 820 e 1280 px «324 mila» e simili non vanno mai a capo fra cifra e unità, nella frase e nelle tessere", async ({ open }) => {
  for (const width of [820, 1280]) {
    const page = await open("/lavoro", { width, height: width === 820 ? 1180 : 800 });
    const { found, broken } = await brokenFigures(page);
    assert.ok(found >= 3, `a ${width} px non ci sono cifre con «mila» o «mln» da misurare`);
    assert.deepEqual(broken, [], `a ${width} px`);
    for (const government of [governmentNamed("Monti"), governmentNamed("Conte II")]) {
      await chooseGovernment(page, government);
      assert.deepEqual((await brokenFigures(page)).broken, [], `a ${width} px, governo ${government.name}`);
    }
  }
});

check(run, "LAV-11", "nessun comando fra le tessere e il grafico", async ({ open }) => {
  for (const width of [390, 820, 1280]) {
    const page = await open("/lavoro", { width, height: width === 820 ? 1180 : 844 });
    assert.deepEqual(await controlsAboveChart(page), [], `a ${width} px`);
  }
});

check(run, "LAV-12", "nessun titolo di scheda «Serie storica»", async ({ open }) => {
  for (const lang of LANGS) {
    const page = await open("/lavoro", { lang });
    const titles = await page.locator("main :is(h1, h2, h3, summary, .analysis-number)").allInnerTexts();
    assert.ok(!titles.some(title => /serie storica|time series|historical series/i.test(title)), titles.join(" | "));
  }
});

check(run, "LAV-13", "a 390 px la didascalia della tabella non è tagliata, in tutte e due le viste", async ({ open }) => {
  const page = await open("/lavoro", { width: 390, height: 844 });
  await checkValuesTable(page, LAVORO, LAVORO.tableCaption);
  await page.locator('[data-view="delta"]').click();
  await settle(page);
  const caption = await readText(page.locator("[data-table-caption]"));
  assert.equal(
    caption,
    "Persone in più o in meno rispetto all’ultimo trimestre prima dell’insediamento del governo di quel trimestre, in migliaia. Attribuzione e differenze sono calcoli del portale."
  );
  const clipped = await page
    .locator("[data-table-caption]")
    .evaluate(node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1);
  assert.equal(clipped, false);
});

// ─── CRE ─────────────────────────────────────────────────────────────────────────────────────

check(run, "CRE-01", "l'h1 è «Cresciamo quanto gli altri?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open("/crescita", { theme }));
    assert.equal(italian.h1, CRESCITA.h1);
    const english = await firstScreen(await open("/crescita", { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "CRE-02",
  "la prima frase dà la crescita del PIL italiano durante il governo in carica e quella della UE-27, calcolate sull'indice",
  async ({ open }) => {
    for (const theme of THEMES) assert.equal(await leadText(await open("/crescita", { theme })), gdpLeadText(CURRENT));
    const english = await leadText(await open("/crescita", { lang: "en" }));
    const span = spanOf(GDP_PERIODS, CURRENT);
    assert.ok(english.includes(`${FORMATS.en.one.format(must(gdpChange("IT", span), "Italia").value)}%`), english);
    assert.ok(english.includes(`${FORMATS.en.one.format(must(gdpChange("EU27_2020", span), "UE").value)}%`), english);
    assert.equal(english, englishLead(growthLead(TRANSLATE_EN, "en-GB", comeVa, CURRENT.id)));
  }
);

check(
  run,
  "CRE-03",
  "a 390×844 la glossa del PIL sta sotto la risposta e sopra il grafico, nessun comando, la cifra UE-27 dopo il grafico; «PIL» porta al vocabolario",
  async ({ open }) => {
    const page = await open("/crescita", { width: 390, height: 844 });
    await scrollToTop(page);
    assert.deepEqual(await controlsInFirstScreen(page), []);
    // La scheda condivisa (D26): domanda e risposta, la glossa nella testa, il grafico, le cifre di contorno.
    const layout = await layoutOf(page);
    const note = must(layout.note, "glossa del PIL");
    assert.ok(
      layout.lead.bottom <= layout.answer.top &&
        layout.answer.bottom <= note.top &&
        note.bottom <= layout.chart.top &&
        layout.chart.bottom <= layout.values.top,
      JSON.stringify(layout)
    );
    assert.ok(Math.abs(layout.chart.top - 630) <= 80, `il grafico parte a ${layout.chart.top} px, nella #37 a 630`);
    assert.ok((await readText(page.locator(GLOSS))).includes("prodotto interno lordo"), "la glossa dice che cos'è il PIL");
    await page.locator(`${GLOSS} a.term-link[href="/vocabolario#pil"]`).click();
    await page.waitForURL(url => url.pathname === "/vocabolario" && url.hash === "#pil");
    assert.ok((await page.locator("#pil").count()) > 0, "la parola «PIL» esiste nel vocabolario");
  }
);

check(run, "CRE-04", "il titolo della scheda dice «Quanto è cresciuto il PIL dal 2000?» e non ripete la domanda della pagina", async ({ open }) => {
  const page = await open("/crescita");
  assert.equal(await readText(page.locator("#come-va-title")), CRESCITA.title);
  assert.notEqual(CRESCITA.title, CRESCITA.h1);
});

check(run, "CRE-05", "la pastiglia della legenda spegne e riaccende la linea del paese, e la tessera lo dice", async ({ open }) => {
  const page = await open("/crescita", { width: 1280, height: 800 });
  const chip = page.locator('[data-legend] [data-toggle-geo="DE"]');
  assert.equal(await chip.getAttribute("aria-pressed"), "true");
  assert.ok((await lineCount(page, "DE")) > 0, "la linea della Germania è disegnata");
  await chip.click();
  assert.equal(await chip.getAttribute("aria-pressed"), "false");
  assert.equal(await lineCount(page, "DE"), 0, "la linea della Germania è spenta");
  await chip.click();
  assert.equal(await chip.getAttribute("aria-pressed"), "true");
  assert.ok((await lineCount(page, "DE")) > 0, "la linea della Germania è tornata");
  const italy = page.locator('[data-legend] [data-toggle-geo="IT"]');
  await italy.click();
  // L'Italia è la risposta della scheda (D26): è lì che la cifra avverte della linea spenta.
  assert.ok((await readText(page.locator("[data-answer]"))).includes("linea spenta nel grafico"), "la cifra dell'Italia avverte che la linea è spenta");
  assert.equal(await lineCount(page, "IT"), 0);
});

toConfirm(run, "CRE-05", "la pastiglia spenta resta in legenda, con il nome del paese e lo stato che dice «Mostra …»", async ({ open, observe }) => {
  const page = await open("/crescita", { width: 1280, height: 800 });
  const chip = page.locator('[data-legend] [data-toggle-geo="FR"]');
  await chip.click();
  observe("nome accessibile della pastiglia spenta", await chip.getAttribute("aria-label"));
  assert.equal(await page.locator('[data-legend] [data-toggle-geo="FR"]').count(), 1, "la pastiglia resta");
  assert.equal(await chip.getAttribute("aria-label"), "Mostra Francia nel grafico");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-toggle-geo") ?? ""), "FR", "il fuoco resta sulla pastiglia");
});

check(run, "CRE-06", "«Evidenzia un governo» sposta la fascia evidenziata sul governo scelto e le righe evidenziate della tabella", async ({ open }) => {
  const page = await open("/crescita", { width: 1280, height: 800 });
  const renzi = governmentNamed("Renzi");
  const before = must((await bandBoxes(page, "--band-selected"))[0], "fascia in carica");
  assert.deepEqual([...new Set(await highlightedRows(page))], [CURRENT.name]);
  await chooseGovernment(page, renzi);
  const after = await bandBoxes(page, "--band-selected");
  assert.equal(after.length, 1);
  assert.ok(must(after[0], "fascia di Renzi").left < before.left - 50, "la fascia si è spostata a sinistra, su Renzi");
  assert.deepEqual([...new Set(await highlightedRows(page))], ["Renzi"]);
});

toConfirm(run, "CRE-06", "cifre della scheda e frase in cima passano al governo scelto", async ({ open, observe }) => {
  const page = await open("/crescita");
  const renzi = governmentNamed("Renzi");
  await chooseGovernment(page, renzi);
  observe("frase", await leadText(page));
  observe("cifre", [...(await figuresText(page))]);
  assert.equal(await leadText(page), gdpLeadText(renzi));
  assert.deepEqual(await figuresText(page), gdpFigures(renzi));
});

toConfirm(run, "CRE-07", "toccare una fascia del grafico evidenzia quel governo", async ({ open, observe }) => {
  const page = await open("/crescita", { width: 1280, height: 800 });
  await page.locator("[data-chart]").scrollIntoViewIfNeeded();
  const alt = [...(await bandBoxes(page, "--band-alt"))].sort((a, b) => b.right - b.left - (a.right - a.left));
  const band = must(alt[0], "una fascia non evidenziata");
  const x = (band.left + band.right) / 2;
  await page.mouse.click(x, (band.top + band.bottom) / 2);
  await settle(page);
  observe("governo scelto dopo il tocco", await page.locator("select[data-government]").inputValue());
  assert.notEqual(await page.locator("select[data-government]").inputValue(), CURRENT.id);
  assert.ok(
    (await bandBoxes(page, "--band-selected")).some(box => box.left <= x && x <= box.right),
    "la fascia evidenziata è quella toccata"
  );
});

toConfirm(
  run,
  "CRE-08",
  "«Aggiungi o rimuovi paesi»: un paese entra nel grafico e nella legenda col suo colore; oltre il massimo le caselle si spengono e una nota dice perché",
  async ({ open, observe }) => {
    const page = await open("/crescita", { width: 1280, height: 800 });
    await openPicker(page);
    await page.locator('[data-picker] input[data-geo="PL"]').check();
    await settle(page);
    const chip = page.locator('[data-legend] [data-toggle-geo="PL"]');
    assert.equal(await readText(chip), "Polonia");
    assert.ok((await lineCount(page, "PL")) > 0, "la linea della Polonia è nel grafico");
    assert.ok((await allText(page.locator("[data-table] thead"))).includes("Polonia"), "la colonna della Polonia è in tabella");
    observe("colore della pastiglia della Polonia", (await chip.evaluate(node => getComputedStyle(node).getPropertyValue("--chip"))).trim());
    const candidates = await page
      .locator("[data-picker] input[data-geo]:not([data-geo='EU27_2020']):not([data-geo='EA21'])")
      .evaluateAll(nodes => nodes.map(node => node.getAttribute("data-geo") ?? ""));
    const note = page.locator("[data-picker-note]");
    for (const geo of candidates) {
      if (await note.isVisible()) break;
      const box = page.locator(`[data-picker] input[data-geo="${geo}"]`);
      if ((await box.isChecked()) || (await box.isDisabled())) continue;
      await box.check();
    }
    assert.equal(await note.isVisible(), true, "la nota compare al raggiungimento del massimo");
    const noteText = await readText(note);
    observe("nota", noteText);
    assert.match(noteText, /^Puoi confrontare fino a \d+ paesi oltre all’Italia: per aggiungerne un altro togline uno\.$/);
    const disabled = await page.locator("[data-picker] input[data-geo]:disabled").count();
    observe("caselle spente", disabled);
    assert.ok(disabled > 0, "le caselle non spuntate si spengono");
    const maximum = Number(/fino a (\d+)/.exec(noteText)?.[1]);
    const picked = await page
      .locator("[data-picker] input[data-geo]:checked")
      .evaluateAll(nodes => nodes.map(node => node.getAttribute("data-geo") ?? "").filter(geo => geo !== "IT" && geo !== "EU27_2020" && geo !== "EA21").length);
    assert.equal(picked, maximum, "i paesi spuntati sono il massimo detto dalla nota");
  }
);

check(run, "CRE-09", "«Apri tutti i valori»: la tabella scorre nel suo riquadro, didascalia sopra e intera a 390 px", async ({ open }) => {
  for (const width of [390, 1280]) {
    const page = await open("/crescita", { width, height: width === 390 ? 844 : 800 });
    await checkValuesTable(page, CRESCITA, CRESCITA.tableCaption);
    const overflow = await horizontalOverflow(page);
    assert.equal(overflow.overflows, false, `a ${width} px la pagina scorre di lato: ${overflow.offenders.join("; ")}`);
  }
});

check(
  run,
  "CRE-10",
  "«Metodo e limiti»: la variazione durante un governo è detta calcolo del portale sull'indice Eurostat, con il codice della serie; la fonte nel piede",
  async ({ open }) => {
    const page = await open("/crescita");
    await checkSourceLine(page, CRESCITA);
    const method = await openMethod(page);
    const text = await allText(method);
    for (const phrase of CRESCITA.method) assert.ok(text.includes(phrase), `manca «${phrase}»`);
    assert.ok(text.includes("calcolata dal portale tra l’ultimo trimestre concluso prima dell’insediamento e l’ultimo trimestre attribuito al governo"), text);
    const dataset = must(
      comeVa.source.datasets.find(item => item.id === "gdp"),
      "dataset gdp"
    );
    assert.equal(await readText(method.locator(`a[href="${dataset.apiUrl}"]`)), dataset.code);
  }
);

check(run, "CRE-11", "la glossa del PIL sta sopra il grafico, a tutte le larghezze", async ({ open }) => {
  for (const width of [390, 820, 1280]) {
    const page = await open("/crescita", { width, height: width === 820 ? 1180 : 844 });
    const layout = await layoutOf(page);
    const note = must(layout.note, "glossa del PIL");
    assert.ok(note.bottom <= layout.chart.top, `a ${width} px la glossa (fino a ${note.bottom}) sta sotto l'inizio del grafico (${layout.chart.top})`);
    assert.equal(await page.locator(`${GLOSS} a.term-link[href="/vocabolario#pil"]`).count(), 1, "la glossa compare una volta sola");
  }
});

check(run, "CRE-12", "nessun comando prima del grafico, a tutte le larghezze", async ({ open }) => {
  for (const width of [390, 820, 1280]) {
    const page = await open("/crescita", { width, height: width === 820 ? 1180 : 844 });
    assert.deepEqual(await controlsAboveChart(page), [], `a ${width} px`);
  }
});

toConfirm(run, "CRE-13", "la base dell'indice («2015 = 100») è detta sopra il grafico, prima di ogni cifra dell'indice", async ({ open, observe }) => {
  const page = await open("/crescita", { width: 390, height: 844 });
  const layout = await layoutOf(page);
  const note = await readText(page.locator(GLOSS));
  const figures = await figuresText(page);
  observe("glossa sopra il grafico", note);
  observe("cifre", [...figures]);
  assert.ok(note.includes("Indice: 2015 = 100"), note);
  assert.ok(must(layout.note, "glossa").bottom <= layout.chart.top);
  assert.ok(!/\b1\d\d,\d\b/.test(figures.join(" ")), "le cifre della scheda non danno un valore dell'indice senza la base");
});

// ─── PRF ─────────────────────────────────────────────────────────────────────────────────────

check(run, "PRF-01", "l'h1 è «Quanto pesano tasse e contributi sul PIL?» e in inglese è la domanda del menu, nei due temi", async ({ open }) => {
  for (const theme of THEMES) {
    const italian = await firstScreen(await open("/pressione-fiscale", { theme }));
    assert.equal(italian.h1, FISCO.h1);
    const english = await firstScreen(await open("/pressione-fiscale", { theme, lang: "en" }));
    assert.equal(english.h1, english.menuQuestion);
    assert.notEqual(english.h1, italian.h1);
  }
});

check(
  run,
  "PRF-02",
  "la prima frase dà la pressione fiscale italiana sull'ultimo anno pubblicato per l'Italia e poi il confronto con la UE-27",
  async ({ open }) => {
    for (const theme of THEMES) assert.equal(await leadText(await open("/pressione-fiscale", { theme })), taxLeadText(CURRENT));
    const english = await leadText(await open("/pressione-fiscale", { lang: "en" }));
    const span = spanOf(TAX_PERIODS, CURRENT);
    const italy = must(taxChange("IT", span), "Italia");
    assert.ok(english.includes(`${FORMATS.en.one.format(italy.from)}%`) && english.includes(`${FORMATS.en.one.format(italy.to)}%`), english);
    assert.ok(english.includes("EU-27"), english);
    assert.equal(english, englishLead(taxLead(TRANSLATE_EN, "en-GB", comeVa, CURRENT.id)));
  }
);

check(
  run,
  "PRF-03",
  "a 390×844 la glossa della pressione fiscale sta sotto la risposta e sopra il grafico, nessun comando, la cifra UE-27 dopo il grafico; i termini portano al vocabolario",
  async ({ open }) => {
    const page = await open("/pressione-fiscale", { width: 390, height: 844 });
    await scrollToTop(page);
    assert.deepEqual(await controlsInFirstScreen(page), []);
    const layout = await layoutOf(page);
    const note = must(layout.note, "glossa della pressione fiscale");
    assert.ok(
      layout.lead.bottom <= layout.answer.top &&
        layout.answer.bottom <= note.top &&
        note.bottom <= layout.chart.top &&
        layout.chart.bottom <= layout.values.top,
      JSON.stringify(layout)
    );
    assert.ok(Math.abs(layout.chart.top - 698) <= 80, `il grafico parte a ${layout.chart.top} px, nella #37 a 698`);
    await page.locator(`${GLOSS} a.term-link[href="/vocabolario#pressione-fiscale"]`).click();
    await page.waitForURL(url => url.pathname === "/vocabolario" && url.hash === "#pressione-fiscale");
    assert.ok((await page.locator("#pressione-fiscale").count()) > 0, "la voce «pressione fiscale» esiste nel vocabolario");
  }
);

check(run, "PRF-04", "il titolo della scheda è «Com'è cambiata la pressione fiscale dal 1995?»", async ({ open }) => {
  const page = await open("/pressione-fiscale");
  assert.equal(await readText(page.locator("#come-va-title")), FISCO.title);
});

check(run, "PRF-05", "legenda, governo evidenziato, paesi aggiunti, tabella e metodo si comportano come su /crescita", async ({ open }) => {
  const page = await open("/pressione-fiscale", { width: 1280, height: 800 });
  const chip = page.locator('[data-legend] [data-toggle-geo="FR"]');
  assert.ok((await lineCount(page, "FR")) > 0);
  await chip.click();
  assert.equal(await lineCount(page, "FR"), 0, "la pastiglia spegne la linea");
  await chip.click();
  assert.ok((await lineCount(page, "FR")) > 0, "e la riaccende");
  const prodi = governmentNamed("Prodi II");
  const before = must((await bandBoxes(page, "--band-selected"))[0], "fascia in carica");
  await chooseGovernment(page, prodi);
  assert.ok(must((await bandBoxes(page, "--band-selected"))[0], "fascia di Prodi II").left < before.left - 50);
  assert.deepEqual([...new Set(await highlightedRows(page))], ["Prodi II"]);
  await openPicker(page);
  await page.locator('[data-picker] input[data-geo="PL"]').check();
  await settle(page);
  assert.ok((await lineCount(page, "PL")) > 0, "un paese aggiunto entra nel grafico");
  await checkValuesTable(page, FISCO, "Pressione fiscale, % del PIL. Il governo di ogni periodo è un’attribuzione del portale.");
  await checkSourceLine(page, FISCO);
  const method = await openMethod(page);
  const text = await allText(method);
  for (const phrase of FISCO.method) assert.ok(text.includes(phrase), `manca «${phrase}»`);
  const dataset = must(
    comeVa.source.datasets.find(item => item.id === "taxes"),
    "dataset taxes"
  );
  assert.equal(await readText(method.locator(`a[href="${dataset.apiUrl}"]`)), dataset.code);
});

check(run, "PRF-06", "le variazioni della pressione fiscale sono in punti, non in percentuale", async ({ open }) => {
  const page = await open("/pressione-fiscale");
  for (const government of [CURRENT, governmentNamed("Renzi")]) {
    await chooseGovernment(page, government);
    // La risposta (l'Italia) e la cifra di contorno (la UE-27), D26.
    const figures = await page.locator("[data-answer] > div b, [data-values] > div b").allInnerTexts();
    assert.equal(figures.length, 2);
    for (const figure of figures) assert.match(norm(figure), /^([+−±]\d+,\d punti|invariata)$/, `variazione «${figure}»`);
    assert.deepEqual(await figuresText(page), taxFigures(government));
  }
  await chooseGovernment(page, CURRENT);
  // «punti percentuali» la prima volta, nella frase in testa (D36).
  assert.match(await leadText(page), /: \d+,\d punti percentuali in (più|meno)\./);
});

check(run, "PRF-07", "la risposta usa l'ultimo anno dell'Italia, non l'ultimo anno in comune con la UE-27", async ({ open }) => {
  const page = await open("/pressione-fiscale");
  const italy = must(comeVa.taxes.series["IT"], "serie italiana");
  const europe = must(comeVa.taxes.series["EU27_2020"], "serie UE-27");
  const lastItaly = lastObservedIndex(italy, italy.length - 1);
  const lastEurope = lastObservedIndex(europe, europe.length - 1);
  assert.ok(lastItaly > lastEurope, "lo snapshot ha ancora un anno dell'Italia oltre l'ultimo della UE-27");
  const lead = await leadText(page);
  const italian = must(lead.split(" Nella UE-27")[0], "parte italiana della frase");
  const year = must(TAX_PERIODS[lastItaly], "ultimo anno italiano").year;
  assert.ok(italian.endsWith(`del ${year}: ${/\d+,\d punti percentuali in (più|meno)/.exec(italian)?.[0] ?? "?"}.`), italian);
  assert.ok(italian.includes(`${withArticle(must(italy[lastItaly], "ultimo valore"), ["allo ", "all’", "al "])} del ${year}`), italian);
  assert.ok(!italian.includes(`del ${must(TAX_PERIODS[lastEurope], "ultimo anno UE").year}:`), "la parte italiana non si ferma all'ultimo anno della UE-27");
});

check(run, "PRF-08", "la glossa della pressione fiscale sta sopra il grafico, a tutte le larghezze", async ({ open }) => {
  for (const width of [390, 820, 1280]) {
    const page = await open("/pressione-fiscale", { width, height: width === 820 ? 1180 : 844 });
    const layout = await layoutOf(page);
    const note = must(layout.note, "glossa della pressione fiscale");
    assert.ok(note.bottom <= layout.chart.top, `a ${width} px la glossa (fino a ${note.bottom}) sta sotto l'inizio del grafico (${layout.chart.top})`);
    assert.equal(await page.locator(`${GLOSS} a.term-link[href="/vocabolario#pressione-fiscale"]`).count(), 1);
  }
});
