// I controlli di /regioni (REG), /europa (EUR) e /ricchezza (RIC) di docs/comportamento-atteso.md.
// Le cifre attese si calcolano qui dagli snapshot di public/data/, scritti a mano e non con i
// modelli del sito, così un errore del sito non si copia nel test. Le attese che il documento dice
// «(da confermare)» stanno in toConfirm(); la parte ferma dello stesso codice resta in check().
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { Locator, Page } from "playwright";
import {
  FIRST_SCREEN,
  HEIGHTS,
  WIDTHS,
  check,
  consoleErrors,
  firstScreen,
  horizontalOverflow,
  normalizeText,
  openAllDetails,
  blockSnapshot,
  settle,
  startE2E,
  toConfirm,
  waitForData,
  assertPairBars,
  coinPilesShape,
  scaleBarRows,
  signedColumnsShape
} from "./harness.ts";
import { assertCoinPilesAnswerAt } from "./harness-f.ts";
import { decodeEuropeSnapshot } from "../../src/site/europe-wire.ts";
import { assertRankBars, rankBarsShape } from "./harness-d.ts";
import { E2EError } from "./services.ts";
import { escapeRegExp } from "../regexp-helpers.ts";
import {
  isEuropeWireSnapshot,
  isInflationSnapshot,
  isComuniTransfersSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot,
  type ComuniTransfersSnapshot,
  type EuropeSnapshot,
  type InflationSnapshot,
  type TerritorialAccountsSnapshot,
  type WealthSnapshot
} from "../../src/site/types.ts";

const run = await startE2E();

// ─── Snapshot e formati ──────────────────────────────────────────────────────────────────────

async function loadSnapshot<Snapshot>(name: string, guard: (value: unknown) => value is Snapshot): Promise<Snapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL(`../../public/data/${name}.json`, import.meta.url), "utf8"));
  if (!guard(parsed)) throw new E2EError(`public/data/${name}.json non ha la forma del suo tipo in src/site/types.ts`);
  return parsed;
}

const transfers: ComuniTransfersSnapshot = await loadSnapshot("comuni-transfers", isComuniTransfersSnapshot);
const territorial: TerritorialAccountsSnapshot = await loadSnapshot("territorial-accounts", isTerritorialAccountsSnapshot);
// europe.json è il formato compatto di trasporto: le serie si ricavano con la stessa funzione del sito.
const europe: EuropeSnapshot = decodeEuropeSnapshot(await loadSnapshot("europe", isEuropeWireSnapshot));
const wealth: WealthSnapshot = await loadSnapshot("wealth", isWealthSnapshot);
const inflation: InflationSnapshot = await loadSnapshot("inflation", isInflationSnapshot);

const NBSP = " ";
const MINUS = "−";

// Spazi indivisibili e a capo ridotti a uno spazio: per confrontare testi senza guardare l'impaginazione.
function plain(text: string): string {
  return text.replaceAll(NBSP, " ").replace(/\s+/g, " ").trim();
}

// Il numero all'italiana: punto delle migliaia, virgola decimale.
function italian(value: number, decimals: number): string {
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: true }).format(value);
}

// Il numero scritto in una pagina italiana, letto come numero: «1.234,5» → 1234.5, «−3,6» → -3.6.
function parseItalian(text: string): number {
  const cleaned = plain(text)
    .replace(MINUS, "-")
    .replace(/[^\d,.-]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  return Number(cleaned);
}

function must<Value>(value: Value | null | undefined, what: string): Value {
  if (value === null || value === undefined) throw new E2EError(`Manca ${what}`);
  return value;
}

// Aspetta che lo scorrimento (il foglio di stile ha scroll-behavior: smooth, e settle() non lo
// aspetta) si fermi: due letture uguali a 120 ms di distanza.
async function settleScroll(page: Page): Promise<void> {
  let previous = Number.NaN;
  for (let round = 0; round < 50; round += 1) {
    const current = await page.evaluate(() => window.scrollY);
    if (current === previous) break;
    previous = current;
    await page.waitForTimeout(120);
  }
  await settle(page);
}

async function textsOf(locator: Locator): Promise<string[]> {
  return locator.evaluateAll(elements => elements.map(element => element.textContent));
}

async function visibleText(locator: Locator): Promise<string> {
  return normalizeText(await locator.innerText());
}

// Apre «Dettagli, metodo e fonte» di una scheda leggera (D38), se è chiuso: lì stanno «Tutti gli
// anni ▾», le cifre di contorno, le note, la tabella, il metodo, la fonte e «Condividi».
async function openCardDetails(page: Page, card: string): Promise<void> {
  const details = page.locator(`${card} details.card-details`).first();
  if (await details.evaluate(element => element instanceof HTMLDetailsElement && element.open)) return;
  await details.locator("summary").first().click();
  await settle(page);
}

// La domanda apre la pagina. La fonte si legge nel riepilogo dei dettagli del primo grafico.
async function assertOpener(page: Page, question: string, officialSource: RegExp): Promise<void> {
  const screen = await firstScreen(page);
  assert.equal(screen.h1, question);
  assert.equal(screen.menuQuestion, question, "la domanda del menu");
  assert.ok(screen.h1Visible && screen.h1InFirstScreen);
  assert.equal(await page.locator("main h1:first-child").count(), 1, "l'h1 è il primo elemento dell'apertura");
  const source = page.locator("main .thread-card > details.card-details > summary .chart-source");
  assert.ok(await source.isVisible(), "la fonte è visibile");
  assert.ok(
    await source.evaluate(element => element.matches(".chart-panel ~ details.card-details > summary .chart-source")),
    "la fonte è nel riepilogo dei dettagli del primo grafico"
  );
  assert.match(await visibleText(source), officialSource);
}

// ─── REG: /regioni ───────────────────────────────────────────────────────────────────────────
// /regioni sul modello A2, su «Il dato parla da sé» (14 dicembre 2026): la differenza per abitante fra
// entrate e spese senza interessi dei 21 territori CPT, [entrate − (spese − interessi)] × 1.000.000 ÷
// abitanti Eurostat al 1° gennaio dello stesso anno, arrotondata all'euro dopo la divisione, con una forma
// per domanda: una fila di 21 quadratini, due file di quadratini sulla stessa misura, una linea. Le attese
// si rifanno qui da territorial-accounts.json, senza src/site/regioni-model.ts. Ritirati con il modello
// A2: REG-02, REG-05, REG-06, REG-08, REG-10, REG-11, REG-12, REG-13, REG-16 e REG-17.

const REG_PATH = "/regioni";
const REG_DEFAULT = "01";

interface RegionRow {
  readonly code: string;
  readonly name: string;
  readonly year: number;
  readonly population: number;
  readonly revenue: number;
  readonly spending: number;
  readonly residual: number;
}

// Un territorio in un anno, o null se mancano gli abitanti: nessuna stima.
function regionRow(code: string, year: number): RegionRow | null {
  const region = must(
    territorial.regions.find(item => item.code === code),
    `territorio ${code}`
  );
  const index = territorial.years.indexOf(year);
  const population = region.population[index];
  if (index === -1 || typeof population !== "number") return null;
  const revenue = must(region.revenue.total[index], `entrate ${code} ${year}`);
  const withoutInterest = must(region.spending.total[index], `spese ${code} ${year}`) - must(region.interest[index], `interessi ${code} ${year}`);
  const head = (millions: number): number => Math.round((millions * 1_000_000) / population);
  return {
    code,
    name: region.name,
    year,
    population,
    revenue: head(revenue),
    spending: head(withoutInterest),
    residual: head(revenue - withoutInterest)
  };
}

// L'ultimo anno con gli abitanti di tutti i territori, e il primo.
const REG_FULL_YEARS = territorial.years.filter(year => territorial.regions.every(region => regionRow(region.code, year) !== null));
const REG_YEAR = must(REG_FULL_YEARS.at(-1), "ultimo anno con gli abitanti di tutti");
const REG_FIRST = must(REG_FULL_YEARS[0], "primo anno con gli abitanti di tutti");
const REG_RANKING = territorial.regions
  .map(region => must(regionRow(region.code, REG_YEAR), region.code))
  .sort((a, b) => b.residual - a.residual || a.code.localeCompare(b.code));

function regionHistory(code: string): readonly RegionRow[] {
  return territorial.years.filter(year => year >= REG_FIRST).flatMap(year => regionRow(code, year) ?? []);
}

// «+6.966», «−4.213»: il residuo con il segno, come nelle righe.
const regSigned = (value: number): string => (value === 0 ? "0" : `${value < 0 ? MINUS : "+"}${italian(Math.abs(value), 0)}`);
const REG_ABOVE = REG_RANKING.filter(row => row.residual > 0).length;
// Il nome di un territorio nella classifica: le due province autonome accorciate, come nel sito.
const regShort = (name: string): string => name.replace(/^Provincia Autonoma di /, "Prov. ");

check(run, "REG-01", "la domanda del menu apre la pagina e la fonte segue il primo grafico, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(REG_PATH, { lang });
    await assertOpener(
      page,
      lang === "it" ? "In quali territori le entrate pubbliche superano le spese?" : "In which territories does public revenue exceed spending?",
      /Conti Pubblici Territoriali/
    );
  }
});

check(run, "REG-23", "la prima frase conta i territori dove le entrate superano le spese, già nell'HTML", async ({ open }) => {
  const expected = `Nel ${String(REG_YEAR)}, in ${String(REG_ABOVE)} territori su 21 le entrate pubbliche superano le spese, senza contare gli interessi sul debito.`;
  const page = await open(REG_PATH);
  assert.equal(plain(await page.locator("#regions-answer").innerText()), expected);
  const staticHtml = await readFile(new URL("../../public/regioni.html", import.meta.url), "utf8");
  const prerendered = must(/<b id="regions-answer" data-lead="regions-lead">([^<]*)<\/b>/.exec(staticHtml)?.[1], "la frase nell'HTML statico");
  assert.equal(plain(prerendered), expected, "la frase dell'HTML è quella dei dati");
});

check(
  run,
  "REG-03",
  "sotto la frase: non è quanto pagano e ricevono i residenti; nei dettagli il residuo è un calcolo del portale, col vocabolario, anche senza JavaScript",
  async ({ open }) => {
    for (const lang of ["it", "en"] as const) {
      const page = await open(REG_PATH, { lang, javaScript: false });
      assert.match(
        plain(await page.locator("#regioni .home-source").innerText()),
        lang === "it" ? /Non è quanto pagano e ricevono i residenti\.$/ : /It is not what residents pay and receive\.$/
      );
      const details = page.locator("#residuo-dettagli");
      assert.match(plain(await details.evaluate(node => node.textContent)), lang === "it" ? /un calcolo del portale/ : /a portal calculation/);
      assert.equal(await details.locator('a[href$="/vocabolario#residuo-fiscale"]').count(), 1, `${lang}: «residuo fiscale» porta al vocabolario`);
    }
  }
);

check(run, "REG-04", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const screen = await firstScreen(await open(REG_PATH, { ...FIRST_SCREEN, lang }));
    assert.deepEqual(screen.controlsBeforeAnswer, [], lang);
    assert.equal(screen.answerInFirstScreen, true, `${lang}: la frase finisce a ${String(screen.answerBottom)} px`);
  }
});

check(run, "REG-24", "in ordine le cinque domande, numerate, senza scheda scura e senza «Rivalutato a oggi»", async ({ open }) => {
  const page = await open(REG_PATH, { width: 1280, height: HEIGHTS[1280] });
  assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), [
    "Domanda 1 di 5",
    "Domanda 2 di 5",
    "Domanda 3 di 5",
    "Domanda 4 di 5",
    "Domanda 5 di 5"
  ]);
  assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(plain), [
    `Fra ${regShort(must(REG_RANKING[0], "primo").name)} e ${regShort(must(REG_RANKING.at(-1), "ultimo").name)} cambiano le entrate o le spese?`,
    "E nel tuo territorio?",
    "È sempre stato così?",
    "Quali comuni vivono soprattutto di soldi di Stato e regioni?"
  ]);
  assert.deepEqual(
    await page.locator("main #residuo, main #divario, main #componenti, main #storia, main #comuni-enti").evaluateAll(nodes => nodes.map(node => node.id)),
    ["residuo", "divario", "componenti", "storia", "comuni-enti"]
  );
  assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
  assert.equal(await page.getByText("Rivalutato a oggi").count(), 0, "gli euro restano correnti");
});

check(
  run,
  "REG-25",
  "domanda 1: 21 righe con il nome in ordine, una barra per territorio da una sola riga dello zero, a destra dove le entrate superano le spese e a sinistra dove sono più basse, lunga quanto la differenza per abitante; il territorio scelto in primario; tutti i valori nei dettagli",
  async ({ open }) => {
    const page = await open(REG_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#residuo");
    // La risposta è la frase d'apertura: nessuna cifra grande ripetuta sopra il disegno.
    assert.equal(await card.locator(".playground-answer").count(), 0);
    const bars = card.locator(".rank-bars");
    assert.equal(await bars.getAttribute("class"), "rank-bars is-signed");
    await bars.scrollIntoViewIfNeeded();
    await settle(page);
    const shape = await rankBarsShape(bars);
    // Un nome e una cifra con il segno per riga, nell'ordine della classifica.
    assert.deepEqual(
      shape.rows.map(row => [row.name, row.value]),
      REG_RANKING.map(row => [regShort(row.name), `${regSigned(row.residual)} €`])
    );
    // In primario solo il territorio della domanda 3 (il Piemonte all'apertura): nessun colore per chi
    // versa di più o di meno.
    assertRankBars(
      shape,
      REG_RANKING.map(row => row.residual),
      null,
      REG_RANKING.findIndex(row => row.code === REG_DEFAULT),
      "/regioni, domanda 1"
    );
    assert.deepEqual((await bars.locator(".rank-bars-sides > span > span").allInnerTexts()).map(plain), [
      `← ${REG_RANKING.filter(row => row.residual < 0).length} · spese più alte`,
      `entrate più alte · ${REG_RANKING.filter(row => row.residual > 0).length} →`
    ]);
    // L'unità per abitante e il territorio scelto stanno sopra la classifica, prima delle barre (revisione
    // del 14 dicembre 2026: erano sotto, dopo 21 righe, e chi guardava le barre non sapeva che cosa misuravano).
    const unit = card.locator('[data-lead="regions-rank-axis"]');
    const pick = card.locator('[data-lead="regions-rank-pick"]');
    assert.equal(plain(await unit.innerText()), `Entrate meno spese, euro per abitante, ${String(REG_YEAR)}`);
    assert.match(plain(await pick.innerText()), /^In blu Piemonte/);
    const order = await card.evaluate(root => {
      const list = root.querySelector(".rank-bars");
      const before = (selector: string): boolean => {
        const node = root.querySelector(selector);
        return node !== null && list !== null && (node.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      };
      return { unit: before('[data-lead="regions-rank-axis"]'), pick: before('[data-lead="regions-rank-pick"]') };
    });
    assert.deepEqual(order, { unit: true, pick: true }, "l'unità e il territorio scelto sono sopra le barre");
    assert.equal(await card.locator(".rank-bars ~ .chart-axis-title").count(), 0, "nessun titolo dell'asse sotto le barre");
    // Nomi e valori di tutti, con il segno, nella tabella dei dettagli.
    await openAllDetails(page);
    const rows = await card
      .locator('[data-regions-table="ranking"] tbody tr')
      .evaluateAll(trs => trs.map(tr => [...tr.children].map(cell => cell.textContent.trim())));
    assert.deepEqual(
      rows.map(cells => [cells[0], cells.at(-1)]),
      REG_RANKING.map(row => [row.name, regSigned(row.residual)])
    );
    assert.match(
      plain(await page.locator("#residuo-dettagli").innerText()),
      /Non dice quanto pagano e ricevono i residenti, quanto passa fra regioni o come funzionano i servizi\./
    );
  }
);

check(run, "REG-07", "a 390 px le 21 righe stanno dentro la scheda, ognuna con il nome e la cifra leggibili, senza scorrere di lato", async ({ open }) => {
  const page = await open(REG_PATH, FIRST_SCREEN);
  const card = page.locator("#residuo");
  const boxes = await card.locator(".rank-bars-list > .rank-bar").evaluateAll(rows =>
    rows.map(row => {
      const box = (selector: string): DOMRect | undefined => row.querySelector(selector)?.getBoundingClientRect();
      const name = box(".rank-bar-name");
      const value = box(".rank-bar-value");
      const track = box(".rank-bar-track");
      return { left: name?.left ?? 0, right: value?.right ?? 0, track: track?.width ?? 0, nameHeight: name?.height ?? 0 };
    })
  );
  assert.equal(boxes.length, 21);
  const cardBox = await card.evaluate(node => {
    const box = node.getBoundingClientRect();
    return { left: box.left, right: box.right };
  });
  for (const [index, box] of boxes.entries()) {
    assert.ok(box.left >= cardBox.left && box.right <= cardBox.right + 0.5, `riga ${String(index + 1)} dentro la scheda`);
    assert.ok(box.track >= 120, `riga ${String(index + 1)}: una barra che si legge (${String(box.track)} px)`);
    assert.ok(box.nameHeight <= 40, `riga ${String(index + 1)}: il nome sta in due righe al più`);
  }
  assert.equal(new Set(boxes.map(box => Math.round(box.track))).size, 1, "tutte le barre sulla stessa larghezza");
  assert.equal((await horizontalOverflow(page)).overflows, false);
});

// Ogni territorio, scelto dal menu in italiano e in inglese: risposta, barre, titoli, storia, tabelle,
// file e indirizzo seguono insieme, e la scala delle due barre non cambia.
// Una prova per lingua: le due insieme sfioravano il limite di tempo.
for (const lang of ["it", "en"] as const) {
  check(
    run,
    "REG-26",
    `(${lang}) scegliere ognuno dei 21 territori aggiorna insieme risposta, barre, classifica, storia, tabelle, file e indirizzo`,
    async ({ open }) => {
      const page = await open(REG_PATH, { width: 1280, height: HEIGHTS[1280], lang });
      await openAllDetails(page);
      const select = page.locator("#regions-territory");
      assert.equal(await select.isDisabled(), false, `${lang}: il menu si accende con i dati`);
      const high = plain(await page.locator('#componenti [data-lead="regions-territory-scale-high"]').innerText());
      const limit = parseItalian(high.replace(/,/g, "."));
      for (const region of territorial.regions) {
        const row = must(regionRow(region.code, REG_YEAR), region.code);
        await select.selectOption(region.code);
        await settle(page);
        const where = `${lang} ${region.code}`;
        assert.ok(plain(await page.locator('[data-lead="regions-territory-label"]').innerText()).includes(region.name), `${where}: la risposta`);
        const answer = plain(await page.locator('[data-lead="regions-territory-value"]').innerText());
        assert.doesNotMatch(answer, /[+−-]/, `${where}: la risposta non ha segno`);
        assert.equal(parseItalian(answer.replace(/,/g, ".")), Math.abs(row.residual), `${where}: di quanto`);
        const bars = await scaleBarRows(page.locator("#componenti"));
        assert.deepEqual(
          bars.map(bar => parseItalian(bar.value.replace(/,/g, "."))),
          [row.revenue, row.spending],
          `${where}: entrate e spese per abitante`
        );
        assert.equal(plain(await page.locator('#componenti [data-lead="regions-territory-scale-high"]').innerText()), high, `${where}: la scala è la stessa`);
        // Le due barre sulla scala comune: la parte comune fino al valore minore, la differenza come
        // ultimo pezzo della barra delle entrate, e sotto di essa la differenza a parole.
        assertPairBars(bars, row.revenue, row.spending, limit, where);
        assert.equal(parseItalian(must(bars[0], "entrate").note.replace(/,/g, ".")), Math.abs(row.residual), `${where}: la differenza sotto la barra`);
        // Nella classifica della domanda 1 è in primario il territorio scelto, e solo quello.
        assert.deepEqual(
          await page.locator("#residuo .rank-bar.is-answer .rank-bar-name").allInnerTexts(),
          [regShort(region.name)],
          `${where}: la classifica segue la scelta`
        );
        assert.ok(plain(await page.locator('[data-lead="regions-history-label"]').innerText()).includes(region.name), `${where}: la storia`);
        assert.equal(await page.locator('[data-regions-table="history"] tbody tr').count(), regionHistory(region.code).length, `${where}: la tabella`);
        assert.ok(
          plain(
            await page.locator('[data-regions-table="territory"] caption, [data-regions-table="territory"] .scroll-table-caption').first().innerText()
          ).includes(region.name)
        );
        const file = page.locator('#storia a[data-regions-csv="territory"]');
        assert.equal(await file.getAttribute("download"), `regioni-${region.code}.csv`, `${where}: il file`);
        const csv = decodeURIComponent(must(await file.getAttribute("href"), "indirizzo del file").replace(/^data:text\/csv;charset=utf-8,/, "")).trim();
        assert.ok(must(csv.split("\n").at(-1), "ultima riga").endsWith(`,${String(row.residual)}`), `${where}: il file ha il residuo`);
        const url = new URL(page.url());
        assert.equal(url.searchParams.get("regione"), region.code === REG_DEFAULT ? null : region.code, `${where}: l'indirizzo`);
      }
    }
  );
}

check(
  run,
  "REG-30",
  "domanda 2: entrate e spese dei due capi della classifica sulla stessa scala; la risposta è la distanza più grande, in italiano e in inglese",
  async ({ open }) => {
    const first = must(REG_RANKING[0], "primo");
    const last = must(REG_RANKING.at(-1), "ultimo");
    const gaps = [first.revenue - last.revenue, first.spending - last.spending] as const;
    for (const lang of ["it", "en"] as const) {
      const page = await open(REG_PATH, { width: 390, height: 844, lang });
      const card = page.locator("#divario");
      const label = plain(await card.locator("xpath=.//h2").innerText());
      assert.ok(label.includes(regShort(first.name)) && label.includes(regShort(last.name)), `${lang}: ${label}`);
      const number = (text: string): number => parseItalian(text.replace(/,/g, "."));
      assert.equal(number(plain(await card.locator('[data-lead="regions-ends-value"]').innerText())), Math.max(...gaps.map(Math.abs)), lang);
      const limit = number(plain(await card.locator('[data-lead="regions-ends-scale-high"]').innerText()));
      const rows = await scaleBarRows(card);
      assert.equal(rows.length, 4, `${lang}: due coppie di barre`);
      for (const [index, values] of [
        [first.revenue, last.revenue],
        [first.spending, last.spending]
      ].entries()) {
        const [answer = 0, reference = 0] = values;
        const bars = rows.slice(index * 2, index * 2 + 2);
        assert.deepEqual(
          bars.map(bar => number(bar.value)),
          [answer, reference],
          `${lang}, coppia ${String(index + 1)}`
        );
        assert.equal(number(must(bars[0], "primo").note), Math.abs(answer - reference), `${lang}, coppia ${String(index + 1)}: la distanza`);
        assertPairBars(bars, answer, reference, limit, `${lang}, coppia ${String(index + 1)}`);
      }
      // Senza interessi la spesa più alta può cambiare di territorio: lo dice il titolo, non solo i dettagli.
      assert.equal(plain(await card.locator("h3").last().innerText()), lang === "it" ? "Spese senza interessi" : "Spending excluding interest");
      // Il collegamento alla tabella dei 21 territori la apre.
      await card.locator(".card-details > summary").click();
      await card.locator('a[href="#residuo-dettagli"]').click();
      assert.equal(await page.locator('[data-regions-table="ranking"] table').isVisible(), true, `${lang}: la tabella aperta`);
    }
  }
);

check(run, "REG-27", "un link con ?regione= riapre il territorio; un codice ignoto torna al Piemonte e sparisce dall'indirizzo", async ({ open }) => {
  const page = await open(`${REG_PATH}?regione=22`);
  assert.equal(await page.locator("#regions-territory").inputValue(), "22");
  assert.ok(plain(await page.locator('[data-lead="regions-territory-label"]').innerText()).includes("Bolzano"));
  for (const asked of ["04", "99"]) {
    const unknown = await open(`${REG_PATH}?regione=${asked}`);
    assert.equal(await unknown.locator("#regions-territory").inputValue(), REG_DEFAULT, `?regione=${asked}`);
    assert.equal(new URL(unknown.url()).searchParams.has("regione"), false, `?regione=${asked} sparisce`);
    assert.deepEqual(await consoleErrors(unknown), []);
  }
});

for (const lang of ["it", "en"] as const)
  check(
    run,
    "REG-31",
    `domanda 5 (${lang}): la lente parte dal territorio con la parte più alta, segue il menu e dice quanti comuni sono oltre la metà`,
    async ({ open }) => {
      const page = await open(REG_PATH, { lang, width: 390 });
      const [card, name] = [page.locator("#comuni-enti"), page.locator("#comuni-enti .lens-name")];
      const share = (row: { readonly over: number; readonly comuni: number }): number => row.over / row.comuni;
      const said = async (): Promise<(string | undefined)[]> =>
        (plain(await name.innerText()).match(/\d[\d.,]*/g) ?? []).map(value => value.replace(/[.,]/g, ""));
      const highest = must([...transfers.territories].sort((a, b) => share(b) - share(a))[0], "il primo");
      await name.waitFor();
      assert.deepEqual(await said(), [String(highest.over), String(highest.comuni)]);
      assert.match(
        plain(await card.locator('[data-lead="regions-transfers-value"]').innerText()),
        new RegExp(`^${String(Math.round((100 * transfers.over) / transfers.count))} `)
      );
      const menu = page.locator("#regions-lens-territory:enabled");
      assert.equal(await menu.inputValue(), highest.code);
      for (const row of transfers.territories) {
        await menu.selectOption(row.code);
        assert.deepEqual(await said(), [String(row.over), String(row.comuni)], row.code);
        const [label, lens, key] = [await name.boundingBox(), await card.locator(".lens").boundingBox(), await card.locator(".band-key").boundingBox()];
        assert.ok(label !== null && lens !== null && key !== null, row.code);
        assert.ok(label.y + label.height <= lens.y + 2, `${row.code}: il nome non copre la lente`);
        assert.ok(label.y >= key.y + key.height, `${row.code}: il nome sta sotto la legenda`);
        assert.ok(label.x + label.width <= 390, `${row.code}: il nome sta nello schermo`);
      }
      await page.locator("#regions-territory").selectOption("03");
      assert.equal(await menu.inputValue(), "03", "la lente segue anche il menu della terza domanda");
      await openAllDetails(page);
      assert.equal(await card.locator("#regions-transfers-table tbody tr").count(), 21);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, "nessuno scorrimento di lato");
    }
  );

check(
  run,
  "REG-28",
  "domanda 4: la storia parte dallo stesso anno per tutti, segue il territorio, e risposta, grafico e tabella dicono le stesse cifre con lo stesso segno",
  async ({ open }) => {
    // Un territorio con la linea sopra lo zero, uno con la linea sotto.
    for (const code of [REG_DEFAULT, "19"]) {
      const page = await open(`${REG_PATH}?regione=${code}`, { width: 1280, height: HEIGHTS[1280] });
      await openAllDetails(page);
      const history = regionHistory(code);
      const first = must(history[0], "primo anno");
      const last = must(history.at(-1), "ultimo");
      assert.equal(first.year, REG_FIRST);
      const rows = await page
        .locator('[data-regions-table="history"] tbody tr')
        .evaluateAll(trs => trs.map(tr => [...tr.children].map(cell => cell.textContent.trim())));
      assert.deepEqual(
        rows.map(cells => [Number(cells[0]), cells.at(-1)]),
        [...history].reverse().map(row => [row.year, regSigned(row.residual)])
      );
      // La risposta conta gli anni dalla stessa parte dell'ultimo.
      const same = history.filter(row => (last.residual < 0 ? row.residual < 0 : row.residual > 0)).length;
      assert.equal(plain(await page.locator("#storia .playground-answer b").innerText()), `${String(same)} su ${String(history.length)}`, code);
      // La riga «Sotto lo zero» c'è solo se la linea ci scende; poi di quanto si sono mosse spese ed entrate
      // nell'ultimo anno.
      const before = must(history.at(-2), "penultimo");
      const moved = `Dal ${String(before.year)} al ${String(last.year)}: spese ${regSigned(last.spending - before.spending)} €, entrate ${regSigned(last.revenue - before.revenue)} €.`;
      assert.equal(
        plain(await page.locator('#storia [data-lead="regions-history-key"]').innerText()),
        history.some(row => row.residual < 0) ? `Sotto lo zero: spese più alte delle entrate. ${moved}` : moved,
        code
      );
      await page.locator("#regions-history-chart svg, #regions-history-chart canvas").first().waitFor();
    }
  }
);

check(run, "REG-29", "i link della pagina di prima portano alla domanda giusta, senza i parametri di prima", async ({ open }) => {
  const page = await open(`${REG_PATH}?anno=2010&misura=total#regions-history`);
  await settleScroll(page);
  const url = new URL(page.url());
  assert.equal(url.hash, "#storia");
  assert.equal(url.searchParams.has("anno") || url.searchParams.has("misura"), false);
});

check(run, "REG-09", "nei dettagli della prima domanda l'avvertenza sul Lazio e la regola della guida CPT, con il paragrafo 5.1", async ({ open }) => {
  const page = await open(REG_PATH);
  await openAllDetails(page);
  assert.match(plain(await page.locator("#residuo-dettagli").innerText()), /la spesa delle sedi centrali dei ministeri, a Roma, conta come spesa del Lazio/);
  const link = page.locator('#residuo-dettagli a[href*="guida-ai-conti-pubblici-territoriali-cpt.pdf#page=91"]');
  assert.equal(await link.count(), 1);
  assert.equal(await link.getAttribute("target"), "_blank");
});

check(run, "REG-14", "le tabelle dei dettagli scorrono dentro il loro riquadro, senza allargare la pagina", async ({ open }) => {
  const page = await open(REG_PATH, FIRST_SCREEN);
  await openAllDetails(page);
  assert.equal((await horizontalOverflow(page)).overflows, false);
  assert.ok((await page.locator("#residuo .card-table").count()) === 1);
});

check(run, "REG-15", "i dettagli della classifica dicono la formula e il paragrafo 5.3 della guida CPT", async ({ open }) => {
  const page = await open(REG_PATH);
  await openAllDetails(page);
  const text = plain(await page.locator("#residuo-dettagli").innerText());
  assert.match(text, /\[entrate CPT − \(spese CPT − interessi CPT\)\]/);
  assert.match(text, /5\.3/);
});

check(run, "REG-18", "non c'è «← Tutte le regioni» né un mazzo di schede", async ({ open }) => {
  const page = await open(REG_PATH);
  assert.equal(await page.getByText("Tutte le regioni").count(), 0);
  assert.equal(await page.locator('main [role="tablist"], main .question-deck').count(), 0);
});

check(run, "REG-19", "il menu del territorio sta dopo la classifica dei territori, non prima", async ({ open }) => {
  const page = await open(REG_PATH);
  const after = await page.evaluate(() => {
    const ranking = document.querySelector("#residuo .rank-bars");
    const menu = document.querySelector("#regions-territory");
    return ranking !== null && menu !== null && (ranking.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  });
  assert.equal(after, true);
});

check(run, "REG-20", "nessuna percentuale del residuo, che cambia segno", async ({ open }) => {
  const page = await open(REG_PATH);
  await openAllDetails(page);
  for (const selector of ["#residuo", "#componenti", "#storia"])
    assert.doesNotMatch(plain(await page.locator(selector).innerText()), /residuo[^.]{0,40}\d+(,\d+)?\s?%/i, selector);
});

check(
  run,
  "REG-21",
  "a 390 px ogni riga della classifica ha il nome e la cifra, il primo e l'ultimo territorio ai due capi, in italiano e in inglese",
  async ({ open }) => {
    for (const lang of ["it", "en"] as const) {
      const page = await open(REG_PATH, { ...FIRST_SCREEN, lang });
      const names = (await page.locator("#residuo .rank-bar-name").allInnerTexts()).map(plain);
      const values = (await page.locator("#residuo .rank-bar-value").allInnerTexts()).map(plain);
      assert.equal(names.length, 21, lang);
      for (const value of values) assert.match(value, /^[+−]?€?\d/, `${lang}: ${value}`);
      assert.equal(names[0], regShort(must(REG_RANKING[0], "primo").name), lang);
      assert.equal(names.at(-1), regShort(must(REG_RANKING.at(-1), "ultimo").name), lang);
    }
  }
);

check(run, "REG-22", "nessuna frase dice quanto pesa l'effetto delle sedi centrali sul Lazio", async ({ open }) => {
  const page = await open(REG_PATH);
  await openAllDetails(page);
  assert.doesNotMatch(plain(await page.locator("main").innerText()), /(?:vale|pesa|pari a|circa)[^.]{0,60}(?:sedi centrali|ministeri)[^.]{0,60}\d/i);
});

// ─── EUR: /europa ────────────────────────────────────────────────────────────────────────────
// /europa sul modello A2, su «Il dato parla da sé» (13 dicembre 2026): la spesa delle amministrazioni
// pubbliche (Eurostat gov_10a_exp, TE e COFOG, % del PIL) detta in euro ogni 100 euro prodotti, con una
// forma per domanda: due punti su una scala, una fila di 27 quadratini, una linea, righe attorno allo
// zero. Le attese si rifanno qui da europe.json, senza src/site/europe-page-model.ts. Ritirati con il
// modello A2: EUR-02, EUR-05…14, EUR-15 (le scelte nell'indirizzo), EUR-19, EUR-20, EUR-22…25.

const EUR_PATH = "/europa";
const EU27 = "EU27_2020";
const COUNTRY_CODES: readonly string[] = Object.keys(europe.geographies).filter(code => code !== EU27 && code !== "EA21");
const COFOG = ["GF01", "GF02", "GF03", "GF04", "GF05", "GF06", "GF07", "GF08", "GF09", "GF10"] as const;
type Cofog = (typeof COFOG)[number];

function totalShare(geo: string, year: number): number | null {
  const value = europe.series.TOTAL?.PC_GDP?.[geo]?.[String(year)]?.value;
  return value === undefined || value === null || !Number.isFinite(value) ? null : value;
}

function cofogShare(code: Cofog, geo: string, year: number): number | null {
  const value = europe.series[code]?.PC_GDP?.[geo]?.[String(year)]?.value;
  return value === undefined || value === null || !Number.isFinite(value) ? null : value;
}

// Il nome di un paese in italiano: «EL» è la Grecia, ISO la scrive GR.
function countryName(code: string): string {
  return must(new Intl.DisplayNames("it", { type: "region" }).of(code === "EL" ? "GR" : code), `nome di ${code}`);
}

const tenths = (value: number): number => Math.round(value * 10) / 10;
// «50,4 €»: la percentuale del PIL detta in euro ogni 100 euro prodotti.
const eurEuro = (value: number): string => `${italian(value, 1)} €`;

// L'ultimo anno che hanno tutti i 27 paesi e l'UE-27.
const EUR_YEAR = ((): number => {
  for (let year = 2030; year >= 2000; year -= 1) if ([...COUNTRY_CODES, EU27].every(geo => totalShare(geo, year) !== null)) return year;
  throw new E2EError("Nessun anno comune della spesa totale");
})();
const EUR_ITALY = must(totalShare("IT", EUR_YEAR), "spesa italiana");
const EUR_EU = must(totalShare(EU27, EUR_YEAR), "spesa UE-27");
const EUR_RANKING = COUNTRY_CODES.map(geo => ({ geo, value: must(totalShare(geo, EUR_YEAR), geo) })).sort(
  (a, b) => b.value - a.value || a.geo.localeCompare(b.geo)
);

// L'ultimo anno in cui l'Italia e l'UE-27 hanno tutte e dieci le voci, e le differenze sulle cifre pubblicate.
const EUR_COFOG_YEAR = ((): number => {
  for (let year = 2030; year >= 2000; year -= 1)
    if (COFOG.every(code => cofogShare(code, "IT", year) !== null && cofogShare(code, EU27, year) !== null)) return year;
  throw new E2EError("Nessun anno con tutte le voci COFOG");
})();
const EUR_GAPS = COFOG.map(code => ({
  code,
  gap: tenths(must(cofogShare(code, "IT", EUR_COFOG_YEAR), code) - must(cofogShare(code, EU27, EUR_COFOG_YEAR), code))
}));
// Nel disegno i servizi generali (GF01) sono due righe: gli interessi sul debito (GF0107) e il resto.
const EUR_DRAWN = ((): readonly { readonly gap: number }[] => {
  const interest = (geo: string): number => must(europe.series.GF0107?.PC_GDP?.[geo]?.[String(EUR_COFOG_YEAR)]?.value ?? undefined, `interessi ${geo}`);
  const gap = tenths(interest("IT") - interest(EU27));
  return EUR_GAPS.flatMap(row => (row.code === "GF01" ? [{ gap }, { gap: tenths(row.gap - gap) }] : [{ gap: row.gap }]));
})();

// «+1,8 punti», «−0,7 punti», «±0,0 punti»: le differenze nelle tabelle dei dettagli.
const eurPoints = (value: number): string => `${value > 0 ? "+" : value < 0 ? MINUS : "±"}${italian(Math.abs(value), 1)} punti`;

check(run, "EUR-01", "la domanda del menu apre la pagina e la fonte segue il primo grafico, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(EUR_PATH, { lang });
    await assertOpener(
      page,
      lang === "it" ? "La spesa pubblica italiana è più alta che negli altri paesi UE?" : "Is Italian public spending higher than in other EU countries?",
      /Eurostat/
    );
  }
});

check(
  run,
  "EUR-26",
  "la prima frase dà la spesa pubblica dell'Italia e dell'UE nello stesso anno, in euro ogni 100 euro prodotti con il PIL fra parentesi, già nell'HTML",
  async ({ open }) => {
    const expected = `Nel ${String(EUR_YEAR)} in Italia la spesa pubblica era di ${italian(EUR_ITALY, 1)} euro ogni 100 euro che il paese produce in un anno (il PIL). Nell’Unione europea (UE) di ${italian(EUR_EU, 1)} euro.`;
    const page = await open(EUR_PATH);
    assert.equal(plain(await page.locator("#europa-intro-answer").innerText()), expected);
    const staticHtml = await readFile(new URL("../../public/europa.html", import.meta.url), "utf8");
    const prerendered = must(/<b id="europa-intro-answer" data-lead="eu-lead">([^<]*)<\/b>/.exec(staticHtml)?.[1], "la frase nell'HTML statico");
    assert.equal(plain(prerendered), plain(await page.locator("#europa-intro-answer").innerText()), "la frase dell'HTML è quella dei dati");
    // Che cosa è questa spesa si legge senza aprire nulla, nella riga sotto la frase.
    const scope = plain(await page.locator("#europa .home-source").innerText());
    assert.match(scope, /Stato, regioni, comuni ed enti di previdenza come l’INPS, ogni 100 € prodotti in un anno \(il PIL\)/);
    assert.match(scope, /Non è il bilancio dello Stato\./);
  }
);

check(run, "EUR-03", "a 390×844 il primo schermo ha h1 e frase, e prima della frase nessun comando", async ({ open }) => {
  const screen = await firstScreen(await open(EUR_PATH, FIRST_SCREEN));
  assert.deepEqual(screen.controlsBeforeAnswer, []);
  assert.equal(screen.answerInFirstScreen, true);
});

check(run, "EUR-04", "in inglese a 390 px la risposta sta nella prima schermata", async ({ open }) => {
  const screen = await firstScreen(await open(EUR_PATH, { ...FIRST_SCREEN, lang: "en" }));
  assert.equal(screen.answerInFirstScreen, true, `la frase finisce a ${String(screen.answerBottom)} px`);
});

check(
  run,
  "EUR-27",
  "in ordine le cinque domande, numerate, ognuna con la sua forma, senza scheda scura, righe di barre o riquadri sotto i disegni; poi «Continua» e le altre domande del gruppo",
  async ({ open }) => {
    const page = await open(EUR_PATH, { width: 1280, height: HEIGHTS[1280] });
    const order = ["#europa-intro-answer", "#spesa-ue", "#paesi", "#funzioni", "#interessi", "#storia", ".related-questions"];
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
    assert.deepEqual(positions, [...order.slice(0, -1).map(() => "prima"), "ultimo"]);
    assert.deepEqual(await page.locator("main .thread-question").allInnerTexts(), [
      "Domanda 1 di 5",
      "Domanda 2 di 5",
      "Domanda 3 di 5",
      "Domanda 4 di 5",
      "Domanda 5 di 5"
    ]);
    assert.deepEqual((await page.locator("main .thread-step > h2").allInnerTexts()).map(plain), [
      "E negli altri paesi?",
      "Dove spende più dell’UE, e dove meno?",
      "Quanto pesano gli interessi sul debito?",
      "La spesa è sempre stata sopra l’UE?"
    ]);
    assert.equal(await page.locator("main .analysis-card-dark").count(), 0, "nessuna scheda scura");
    assert.equal(await page.locator("#spesa-ue .scale-bars.is-pair").count(), 1, "domanda 1: due barre da zero sulla stessa scala");
    assert.equal(await page.locator("#paesi .rank-bars").count(), 1, "domanda 2: una riga con il nome per paese");
    assert.equal(await page.locator("#interessi .scale-bars.is-pair").count(), 1, "domanda 4: due barre da zero sulla stessa scala");
    assert.equal(await page.locator("#storia .rank-strip.is-columns.is-signed").count(), 1, "domanda 5: una colonna per anno attorno allo zero");
    assert.equal(await page.locator("#storia :is(.stage-echart, svg, canvas)").count(), 0, "nessun grafico a linee");
    assert.equal(await page.locator("#funzioni .gap-rows").count(), 1, "domanda 3: righe attorno allo zero");
    assert.equal(await page.locator("main [data-reveal]").count(), 5, "i cinque disegni entrano allo scorrimento");
    assert.equal(await page.locator("main :is(.bar-row, .card-callout, .card-caption, .bar-reference-note)").count(), 0);
  }
);

check(
  run,
  "EUR-28",
  "domanda 1: senza ripetere la cifra della frase, Italia e UE nello stesso anno come due barre da zero sulla stessa scala, la distanza a parole sotto il suo tratto; i limiti di lettura nei dettagli",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(EUR_PATH, { width, height: 844 });
      const card = page.locator("#spesa-ue");
      // La cifra dell'Italia è detta una volta, nella frase d'apertura (EUR-26): la scheda non la ripete.
      assert.equal(await card.locator(".playground-answer").count(), 0);
      const rows = await scaleBarRows(card);
      assert.deepEqual(
        rows.map(row => `${plain(row.name)} ${plain(row.value)}`),
        [`Italia ${eurEuro(EUR_ITALY)}`, `UE ${eurEuro(EUR_EU)}`]
      );
      const gap = tenths(EUR_ITALY - EUR_EU);
      assert.equal(
        plain(must(rows[0], "Italia").note),
        gap === 0 ? "" : `${eurEuro(Math.abs(gap))} in ${gap < 0 ? "meno" : "più"} dell’UE`,
        "la distanza a parole, senza il solo segno e senza «punti»"
      );
      assert.equal(await card.locator(".bar-row, .dot-strip").count(), 0, "due barre da zero, non punti");
      const ticks = (await card.locator(".dot-strip-scale .bar-scale > span").allInnerTexts()).map(plain);
      assert.equal(ticks[0], "0", "la scala parte da zero");
      const last = must(ticks.at(-1), "ultima tacca");
      const limit = Number(last.split(" ")[0]?.replace(",", "."));
      assert.ok(limit >= Math.max(EUR_ITALY, EUR_EU), `la scala (${String(limit)}) contiene i due valori`);
      assert.ok(last.endsWith("€"), "l'unità sull'ultima tacca");
      assert.ok(plain(await card.locator(".chart-axis-title").innerText()).length > 0, "la scala dice che cosa misura");
      // La barra dell'UE è lunga il suo valore; quella dell'Italia arriva al più basso dei due e il tratto
      // che segue è la distanza, sulla stessa scala.
      assertPairBars(rows, EUR_ITALY, EUR_EU, limit, `/europa a ${String(width)} px, domanda 1`);
      const label = await card.locator(".scale-bar-note > b").evaluate(node => {
        const track = node.closest(".scale-bar")?.querySelector(".scale-bar-track")?.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return track === undefined ? null : { inside: box.left >= track.left - 0.5 && box.right <= track.right + 0.5 };
      });
      assert.ok(label?.inside, `a ${String(width)} px la cifra della distanza resta dentro la barra`);
    }
    const page = await open(EUR_PATH, { width: 1280, height: HEIGHTS[1280] });
    await openCardDetails(page, "#spesa-ue");
    const details = plain((await page.locator("#spesa-ue .card-details-body").textContent()) ?? "");
    assert.match(details, /bilancio dello Stato.*regole diverse.*solo una parte/);
    assert.match(details, /È un rapporto fra due grandezze, non una parte di ciò che si produce/);
    assert.match(details, /differenza fra le due percentuali: calcolo del portale/);
    assert.match(details, /Spendere di più non significa avere servizi migliori/);
  }
);

check(
  run,
  "EUR-32",
  "domanda 2: il posto dell'Italia fra i 27 paesi; una riga per paese in ordine con il nome, una barra da zero lunga quanto il suo valore, quella dell'Italia in primario, la linea dell'UE; i 27 nella tabella",
  async ({ open }) => {
    const place = EUR_RANKING.findIndex(row => row.geo === "IT");
    for (const width of [390, 1280]) {
      const page = await open(EUR_PATH, { width, height: 844 });
      const card = page.locator("#paesi");
      await card.scrollIntoViewIfNeeded();
      assert.equal(
        plain(await card.locator(".playground-answer b").innerText()),
        `${String(EUR_RANKING.filter(row => row.value > EUR_ITALY).length + 1)}º su ${String(EUR_RANKING.length)}`
      );
      assert.equal(plain(await card.locator(".playground-answer span").innerText()), `Posto dell’Italia fra i 27 paesi dell’UE, ${String(EUR_YEAR)}`);
      const bars = card.locator(".rank-bars");
      assert.equal(await bars.getAttribute("class"), "rank-bars has-reference");
      await settle(page);
      const shape = await rankBarsShape(bars);
      assert.deepEqual(
        shape.rows.map(row => [row.name, row.value]),
        EUR_RANKING.map(row => [countryName(row.geo), eurEuro(row.value)]),
        "ogni paese con il suo nome e la sua cifra"
      );
      assertRankBars(
        shape,
        EUR_RANKING.map(row => row.value),
        EUR_EU,
        place,
        `/europa a ${String(width)} px`
      );
      assert.equal(plain(await bars.locator(".rank-bars-guide b").innerText()), `UE ${eurEuro(EUR_EU)}`);
      const details = plain((await card.locator(".card-details-body").textContent()) ?? "");
      assert.match(details, /Primo vuol dire rapporto più alto, non migliore né peggiore/);
      assert.equal(await card.locator('[data-europe-table="countries"] tbody tr').count(), 28, "i 27 paesi e, in fondo, l'UE-27");
    }
  }
);

check(
  run,
  "EUR-30",
  "domanda 5: da quale anno l'Italia è sopra l'UE, contando dove ci sono tutti e due i dati; una colonna per anno, sopra la riga dello zero di quanto l'Italia supera l'UE e sotto di quanto è sotto",
  async ({ open }) => {
    const years = Object.keys(europe.series.TOTAL?.PC_GDP?.["IT"] ?? {})
      .map(Number)
      .sort((a, b) => a - b);
    const both = years.filter(year => totalShare("IT", year) !== null && totalShare(EU27, year) !== null);
    const isAbove = (year: number): boolean => must(totalShare("IT", year), "IT") > must(totalShare(EU27, year), "UE");
    const isBelow = (year: number): boolean => must(totalShare("IT", year), "IT") < must(totalShare(EU27, year), "UE");
    // Il primo degli ultimi anni di fila sopra l'UE, fino all'ultimo anno comune.
    let since: number | null = null;
    for (const year of [...both].reverse()) {
      if (!isAbove(year)) break;
      since = year;
    }
    const first = must(both[0], "primo anno comune");
    const last = must(both.at(-1), "ultimo anno comune");
    const before = since === null ? [] : both.filter(year => year < since);
    const below = before.filter(isBelow).length;
    const page = await open(EUR_PATH, { width: 1280, height: HEIGHTS[1280] });
    const card = page.locator("#storia");
    const answer = plain(await card.locator(".playground-answer b").innerText());
    const note = plain(await card.locator(".playground-answer small").innerText());
    if (since === null) assert.equal(answer, `${String(both.filter(isBelow).length)} su ${String(both.length)}`);
    else if (since === first) assert.equal(answer, "Sempre sopra l’UE");
    else {
      assert.equal(answer, `Sopra l’UE dal ${String(since)}`);
      const expected =
        below === 0
          ? ""
          : below === before.length
            ? before.length === 1
              ? `Nel ${String(before[0])} era sotto.`
              : before.length === 2
                ? `Nel ${String(before[0])} e nel ${String(before[1])} era sotto.`
                : `Dal ${String(before[0])} al ${String(before.at(-1))} era sempre sotto.`
            : `Dal ${String(before[0])} al ${String(before.at(-1))} era sotto in ${below === 1 ? "1 anno" : `${String(below)} anni`} su ${String(before.length)}.`;
      assert.equal(note, expected);
    }
    const start = must(
      years.find(year => totalShare("IT", year) !== null),
      "primo anno italiano"
    );
    assert.equal(plain(await card.locator(".playground-answer span").innerText()), `Italia e UE, dal ${String(first)} al ${String(last)}`);
    // Una colonna per anno, dal primo all'ultimo anno che hanno tutti e due: sopra la riga dello zero di
    // quanto l'Italia supera l'UE, sotto di quanto è sotto; un anno senza uno dei due dati resta vuoto.
    await card.scrollIntoViewIfNeeded();
    const strip = card.locator(".rank-strip");
    assert.equal(await strip.getAttribute("class"), "rank-strip is-columns is-signed");
    await strip.locator(".rank-strip-cells.is-years").waitFor({ state: "attached" });
    await settle(page);
    const span = years.filter(year => year >= first && year <= last);
    const gaps = span.map(year => {
      const italy = totalShare("IT", year);
      const union = totalShare(EU27, year);
      return italy === null || union === null ? null : tenths(italy - union);
    });
    const high = Math.max(0, ...gaps.map(gap => gap ?? 0));
    const low = Math.max(0, ...gaps.map(gap => -(gap ?? 0)));
    const shape = await signedColumnsShape(strip);
    assert.equal(shape.rises.length, span.length, "una colonna per anno sopra lo zero");
    assert.equal(shape.falls.length, span.length, "e una sotto");
    const close = (drawn: number | undefined, expected: number, what: string): void => {
      assert.ok(drawn !== undefined && Math.abs(drawn - expected) <= 1.5, `${what}: ${String(drawn)}%, atteso ${expected.toFixed(1)}%`);
    };
    close(shape.up, (high / (high + low)) * 100, "la parte del riquadro sopra lo zero");
    gaps.forEach((gap, at) => {
      const label = String(must(span[at], "anno"));
      close(shape.rises[at], high > 0 ? (Math.max(0, gap ?? 0) / high) * 100 : 0, `${label}, sopra lo zero`);
      close(shape.falls[at], low > 0 ? (Math.max(0, -(gap ?? 0)) / low) * 100 : 0, `${label}, sotto lo zero`);
    });
    // Sotto le colonne gli anni: il primo, l'ultimo e i decenni tondi; mai un anno che non è quello della colonna.
    // L'anno della svolta è scritto e segnato sotto la sua colonna; il primo e l'ultimo anno restano scritti
    // se non sono a meno di quattro colonne da lui.
    assert.equal(shape.years.length, span.length);
    const near = (year: number): boolean => since !== null && since !== first && Math.abs(year - since) < 4;
    assert.equal(shape.years[0], near(first) ? "" : String(first));
    assert.equal(shape.years.at(-1), near(last) ? "" : String(last));
    if (since !== null && since !== first) {
      assert.deepEqual(await strip.locator(".rank-year.is-mark").allInnerTexts(), [String(since)], "l'anno della svolta è segnato");
      assert.equal(await strip.locator(".rank-strip-cells.is-up > .rank-cell.is-before").count(), 0, "il colore dice il segno, anche prima della svolta");
    }
    shape.years.forEach((text, at) => {
      if (text !== "") assert.equal(text, String(must(span[at], "anno")), "l'anno scritto è quello della sua colonna");
    });
    // La cifra sta sulla sua colonna: la prima, la più lontana dallo zero e l'ultima.
    const size = (at: number): number => Math.abs(gaps[at] ?? 0);
    const peak = gaps.reduce<number>((best, _, at) => (size(at) > size(best) ? at : best), 0);
    const written = [...new Set([0, peak, gaps.length - 1])].filter(at => at === peak || Math.abs(at - peak) > 1).sort((a, b) => a - b);
    assert.deepEqual(
      (await strip.locator(".rank-cell > b").allInnerTexts()).map(plain),
      written.map(at => {
        const gap = must(gaps[at], "differenza");
        return `${gap > 0 ? "+" : gap < 0 ? MINUS : "±"}${italian(Math.abs(gap), 1)}`;
      }),
      "le cifre sulle colonne"
    );
    assert.ok(plain(await card.locator(".chart-axis-title").innerText()).length > 0, "la scala dice che cosa misura");
    await card.locator("details.card-details > summary").first().click();
    assert.equal(await card.locator('[data-europe-table="history"] tbody tr').count(), years.length, "un anno per riga, tutti");
    await openCardDetails(page, "#storia");
    const details = plain((await card.locator(".card-details-body").last().textContent()) ?? "");
    assert.match(details, /dove manca un dato non c’è una colonna, e la tabella scrive «n\.d\.»/);
    if (start < first) assert.match(details, new RegExp(`L’UE-27 ha il dato dal ${String(first)}: gli anni prima hanno solo il dato dell’Italia`));
  }
);

check(
  run,
  "EUR-29",
  "domanda 3: Italia meno UE per ogni voce, con gli interessi in una riga loro, in euro con il segno, su una scala con lo zero al centro, la stessa per tutte le righe; la risposta è la differenza più grande, a parole",
  async ({ open }) => {
    for (const width of [390, 1280]) {
      const page = await open(EUR_PATH, { width, height: HEIGHTS[1280] });
      const card = page.locator("#funzioni");
      await card.scrollIntoViewIfNeeded();
      const largest = [...EUR_DRAWN].sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap) || b.gap - a.gap)[0];
      const headline = must(largest, "differenza più grande");
      assert.equal(
        plain(await card.locator(".playground-answer b").innerText()),
        `${eurEuro(Math.abs(headline.gap))} in ${headline.gap < 0 ? "meno" : "più"} dell’UE`,
        "la risposta è la differenza più grande, a parole"
      );
      assert.match(plain(await card.locator(".playground-answer span").innerText()), new RegExp(`, ${String(EUR_COFOG_YEAR)}$`));
      const figures = (await card.locator(".gap-row-figure").allInnerTexts()).map(plain);
      assert.equal(figures.length, EUR_DRAWN.length, "tutte le voci, nessuna scelta");
      // Dalla differenza più alta; fino a 0,1 la riga dice «quasi come l’UE», senza cifra (la differenza
      // sta dentro l'arrotondamento dei due valori, e la stessa cifra non si ripete su tre righe).
      const values = EUR_DRAWN.map(row => row.gap).sort((a, b) => b - a);
      assert.deepEqual(
        figures,
        values.map(gap => (gap === 0 ? "come l’UE" : Math.abs(gap) <= 0.1 ? "quasi come l’UE" : `${gap > 0 ? "+" : MINUS}${italian(Math.abs(gap), 1)} €`)),
        "le differenze, dalla più alta"
      );
      assert.match(plain(await card.locator(".gap-scale .chart-axis-title").innerText()), /^Euro in più o in meno dell’UE, ogni 100 euro prodotti$/);
      const limit = Number(
        plain(await card.locator('[data-lead="eu-functions-scale-high"]').innerText())
          .replace("+", "")
          .replace(" €", "")
          .replace(",", ".")
      );
      const measured = await card.locator(".gap-row").evaluateAll(rows =>
        rows.map(row => {
          const halves = [...row.querySelectorAll(".gap-row-half")];
          const bars = halves.map(half => half.querySelector(".gap-row-bar")?.getBoundingClientRect().width ?? 0);
          return { half: halves[0]?.getBoundingClientRect().width ?? 0, left: bars[0] ?? 0, right: bars[1] ?? 0 };
        })
      );
      measured.forEach((row, index) => {
        const value = must(values[index], "valore");
        assert.equal(value < 0 ? row.right : row.left, 0, `${String(value)}: una mezza barra sola, dal lato del segno`);
        assert.ok(Math.abs(Math.max(row.left, row.right) - (Math.abs(value) / limit) * row.half) <= 1.5, `${String(value)} sulla scala ±${String(limit)}`);
      });
      // Sotto sei nomi, che cosa contiene la voce: su una riga sua.
      const glosses = (await card.locator(".gap-row-name small").allInnerTexts()).map(plain).filter(Boolean);
      assert.equal(glosses.length, 6);
      assert.ok(glosses.includes("pensioni, sussidi, assistenza") && glosses.includes("governo, parlamento, uffici"));
      await openCardDetails(page, "#funzioni");
      const rows = card.locator('[data-europe-table="functions"] tbody tr');
      assert.equal(await rows.count(), 11, "tutte e dieci le voci, e gli interessi sotto la loro");
      const cells = (await rows.first().locator("td").allInnerTexts()).map(plain);
      assert.equal(cells.at(-1), eurPoints(Math.max(...EUR_GAPS.map(row => row.gap))));
      const details = plain((await card.locator(".card-details-body").textContent()) ?? "");
      assert.match(details, /Le differenze non sono per abitante e non misurano la qualità dei servizi/);
      assert.match(details, /I servizi pubblici generali \(GF01\) sono divisi in due righe/);
    }
  }
);

check(run, "EUR-34", "domanda 4: gli interessi sul debito di Italia e UE come due barre, e la spesa senza interessi", async ({ open }) => {
  const share = (metric: "TOTAL" | "GF0107", geo: string): number =>
    must(europe.series[metric]?.PC_GDP?.[geo]?.[String(EUR_COFOG_YEAR)]?.value ?? undefined, `${metric} ${geo}`);
  const words = (gap: number): string => `${eurEuro(Math.abs(gap))} in ${gap < 0 ? "meno" : "più"} dell’UE`;
  for (const width of [390, 1280]) {
    const page = await open(EUR_PATH, { width, height: 844 });
    const card = page.locator("#interessi");
    const italy = share("GF0107", "IT");
    const union = share("GF0107", EU27);
    assert.equal(plain(await card.locator(".playground-answer b").innerText()), eurEuro(italy));
    assert.equal(await card.locator(".step-card-link a").getAttribute("href"), "/debito-pubblico#confronto-europeo");
    const without = tenths(share("TOTAL", "IT") - italy - (share("TOTAL", EU27) - union));
    assert.ok(Math.abs(without) > 0.1, "oggi la differenza senza interessi supera l'arrotondamento");
    assert.equal(plain(await card.locator(".playground-answer small").innerText()), `Senza interessi, la spesa italiana è ${words(without)}.`);
    const rows = await scaleBarRows(card);
    assert.deepEqual(
      rows.map(row => `${plain(row.name)} ${plain(row.value)}`),
      [`Italia ${eurEuro(italy)}`, `UE ${eurEuro(union)}`]
    );
    const limit = Number(
      plain(await card.locator('[data-lead="eu-interest-scale-high"]').innerText())
        .split(" ")[0]
        ?.replace(",", ".")
    );
    assertPairBars(rows, italy, union, limit, `/europa a ${String(width)} px, domanda 4`);
  }
});

// Una prova per indirizzo: tutte in una sola sfioravano il limite di tempo.
for (const [address, hash] of [
  [`${EUR_PATH}#europa-spesa`, "#funzioni"],
  [`${EUR_PATH}?voce=GF07&misura=perCapita`, "#funzioni"],
  [`${EUR_PATH}?voce=debt&anno=2020`, "#spesa-ue"],
  [`${EUR_PATH}#europe-comparison`, "#spesa-ue"],
  [`${EUR_PATH}#europe-comparison-classifica`, "#paesi"],
  [`${EUR_PATH}#europe-comparison-storia`, "#storia"]
] as const) {
  check(run, "EUR-31", `il link della pagina di prima ${address} porta alla domanda nuova, senza parametri`, async ({ open }) => {
    const page = await open(address, { width: 1280, height: HEIGHTS[1280] });
    await settle(page);
    const url = new URL(page.url());
    assert.equal(url.search, "", `${address}: i parametri di prima si tolgono`);
    assert.equal(url.hash, hash, address);
  });
}

check(run, "EUR-16", "le cifre hanno il formato del sito, col meno vero", async ({ open }) => {
  const page = await open(EUR_PATH);
  const texts = (await textsOf(page.locator("main :is(.playground-answer, .dot-strip, .rank-strip, .gap-rows, .bar-scale)"))).map(plain);
  const wrong = texts.filter(text => /(?<![\w.])-\d/.test(text) || /\d\.\d (?:€|euro)/.test(text));
  assert.deepEqual(wrong, [], "nessun trattino al posto del meno, la virgola decimale");
  assert.ok(
    texts.some(text => text.includes(MINUS)),
    "le voci sotto l’UE hanno il meno vero"
  );
});

check(run, "EUR-17", "fra l'h1 e la risposta non ci sono schede di argomento né comandi", async ({ open }) => {
  const page = await open(EUR_PATH);
  const before = await page.evaluate(() => {
    const lead = document.querySelector("#europa-intro-answer");
    if (lead === null) return null;
    return [...document.querySelectorAll("main :is(button, select, input, summary, [role='tab'])")]
      .filter(control => Boolean(control.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING))
      .map(control => control.tagName);
  });
  assert.deepEqual(before, []);
});

check(
  run,
  "EUR-18",
  "il nome dell'Italia ha lo stesso peso di quello dell'UE sulle due barre; nella classifica i nomi degli altri paesi hanno tutti lo stesso peso",
  async ({ open }) => {
    const page = await open(EUR_PATH);
    const strip = await page.locator("#spesa-ue .scale-bar-name").evaluateAll(names => names.map(name => getComputedStyle(name).fontWeight));
    assert.equal(strip.length, 2);
    assert.equal(new Set(strip).size, 1, `pesi sulle barre: ${strip.join(", ")}`);
    // Nella classifica il nome dell'Italia è la risposta della scheda, in primario come la sua barra: i
    // nomi degli altri paesi hanno lo stesso peso fra loro.
    const others = await page
      .locator("#paesi .rank-bar:not(.is-answer) .rank-bar-name")
      .evaluateAll(names => names.map(name => getComputedStyle(name).fontWeight));
    assert.equal(others.length, 26);
    assert.equal(new Set(others).size, 1, `pesi nella classifica: ${[...new Set(others)].join(", ")}`);
  }
);

check(run, "EUR-21", "«primo» non vale «migliore»: nessuna classifica di merito, nessuna causa; a 390 px nessuno scorrimento di lato", async ({ open }) => {
  const page = await open(EUR_PATH, FIRST_SCREEN);
  await openAllDetails(page);
  const text = plain(await page.locator("main").innerText());
  assert.doesNotMatch(text, /perché|per colpa|grazie a|covid|pandemi|crisi|miglior[ei] (?:paese|paesi)|peggior[ei] (?:paese|paesi)/i);
  assert.match(text, /la prima è la più alta, non la migliore/);
  const overflow = await horizontalOverflow(page, { openAllDetails: true });
  assert.equal(overflow.overflows, false, `a 390 px nessuno scorrimento di lato: ${overflow.offenders.join("; ")}`);
});

check(run, "EUR-33", "nelle schede chiuse niente «% del PIL», «punti», «UE-27» né sigle di qualità: restano nei dettagli e nelle tabelle", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(EUR_PATH, { lang, width: 390, height: 844 });
    const text = plain(await page.locator("main").innerText());
    assert.doesNotMatch(text, /% del PIL|% of GDP|\bpunti\b|\bpoints\b|UE-27|EU-27|\((?:p|b|e)\)|n\.d\.|n\.a\./, lang);
  }
});

// ─── RIC: /ricchezza ─────────────────────────────────────────────────────────────────────────
// /ricchezza su «Il dato parla da sé» (14 dicembre 2026): la mediana del patrimonio netto fra
// sette famiglie di una fila di 100, i 100 euro di patrimonio divisi fra tre gruppi, la quota del 10% più
// ricco nel 2010 e oggi, la mediana dal 2010 su una linea e la
// ricerca dell'intervallo fra le soglie pubblicate, senza percentile interpolato. Le attese si rifanno qui da wealth.json, senza
// src/site/wealth-model.ts. Ritirati con il modello A2: RIC-05, RIC-07, RIC-08, RIC-09, RIC-12…RIC-18,
// RIC-20, RIC-22…RIC-25.

const WEALTH_PATH = "/ricchezza";
const WEALTH_LATEST = must(
  [...wealth.series].reverse().find(row => row.medianWealth !== null),
  "ultimo periodo con la mediana"
);
const WEALTH_YEAR = WEALTH_LATEST.year;
const WEALTH_MEDIAN = must(WEALTH_LATEST.medianWealth, "mediana");
const WEALTH_THRESHOLDS = must(wealth.thresholds.at(-1), "soglie");
const WEALTH_FIRST = must(
  wealth.series.find(row => row.medianWealth !== null),
  "primo anno con la mediana"
);
// La linea della quarta domanda: la mediana ai prezzi dell'ultimo anno coperto dall'indice ISTAT.
const WEALTH_REAL_YEAR = 2025;
function wealthReal(year: number): number {
  const nominal = must(wealth.series.find(row => row.year === year)?.medianWealth, `mediana ${year}`);
  return (nominal * must(inflation.index[String(WEALTH_REAL_YEAR)], "indice base")) / must(inflation.index[String(year)], `indice ${year}`);
}
function thousands(year: number): string {
  return italian(wealthReal(year) / 1000, 0);
}
const WEALTH_TOP = must(WEALTH_LATEST.top10Share, "quota del 10% più ricco");
const WEALTH_BOTTOM = must(WEALTH_LATEST.bottom50Share, "quota della metà meno ricca");

function euros(value: number): string {
  return `${value < 0 ? MINUS : ""}${italian(Math.abs(value), 0)} €`;
}

// Il periodo della frase in cima: «Nel primo trimestre 2026» se l'ultimo anno si ferma prima del quarto.
const QUARTER_WORDS: Readonly<Record<number, string>> = { 1: "primo", 2: "secondo", 3: "terzo" };
const WEALTH_QUARTER = wealth.coverage.latestQuarter === null ? undefined : QUARTER_WORDS[wealth.coverage.latestQuarter];
const WEALTH_PERIOD =
  WEALTH_YEAR === wealth.coverage.latestYear && WEALTH_QUARTER !== undefined ? `Nel ${WEALTH_QUARTER} trimestre ${WEALTH_YEAR}` : `A fine ${WEALTH_YEAR}`;
const WEALTH_LEAD = `${WEALTH_PERIOD} la famiglia italiana di mezzo aveva un patrimonio netto di ${italian(WEALTH_MEDIAN, 0)} euro: metà delle famiglie ne aveva di meno, metà di più.`;

// Scrive un patrimonio nel campo della sesta domanda e legge il risultato, dopo la pausa della scrittura.
async function typeWealth(page: Page, text: string): Promise<string> {
  const input = page.locator("#wealth-amount");
  await input.fill(text);
  await input.press("Enter");
  await settle(page);
  return plain(await page.locator("#wealth-search-result").innerText());
}

check(run, "RIC-01", "l'h1 è la domanda, in italiano e in inglese", async ({ open }) => {
  for (const lang of ["it", "en"] as const) {
    const page = await open(WEALTH_PATH, { lang });
    assert.equal(
      await visibleText(page.locator("main h1")),
      lang === "it" ? "Quanto possiede una famiglia italiana?" : "How much does an Italian household own?"
    );
  }
});

check(run, "RIC-02", "la prima frase dice la mediana del patrimonio netto, con il periodo, già nell'HTML", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  assert.equal(plain(await page.locator("#ricchezza-intro-answer").innerText()), WEALTH_LEAD);
  assert.equal(plain(await page.locator('#mediana [data-lead="wealth-median-value"]').innerText()), euros(WEALTH_MEDIAN));
  assert.equal(await page.locator('#mediana [data-lead="wealth-median-value"]').count(), 1, "la mediana una volta sola nella scheda");
  assert.equal(WEALTH_THRESHOLDS.p50, WEALTH_MEDIAN, "la soglia p50 è la stessa mediana");
});

check(
  run,
  "RIC-03",
  "h1 e frase prima di ogni comando; nessun «Come pubblicato / Rivalutato a oggi»; la cifra della prima domanda sta sulla riga della 50ª famiglia, fra le sette delle soglie pubblicate",
  async ({ open }) => {
    const page = await open(WEALTH_PATH, { width: 1280 });
    assert.equal(await page.locator("#value-mode-switch, [data-value-mode]").count(), 0, "la pagina non rivaluta");
    const order = await page.evaluate(() => {
      const top = (selector: string): number => document.querySelector(selector)?.getBoundingClientRect().top ?? -1;
      const firstControl = document.querySelector("main :is(button, select, input):not([type=hidden])");
      return {
        h1: top("main h1"),
        lead: top("#ricchezza-intro-answer"),
        figure: top('#mediana [data-lead="wealth-median-value"]'),
        control: firstControl?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY
      };
    });
    assert.ok(order.h1 < order.lead && order.lead < order.control, JSON.stringify(order));
    const rows = await page.locator("#mediana .rank-bar").evaluateAll(bars =>
      bars.map(bar => ({
        value: bar.querySelector(".rank-bar-value")?.textContent.replace(/\u00a0/g, " ") ?? "",
        width: bar.querySelector(".rank-bar-fill")?.getBoundingClientRect().width ?? 0,
        answer: bar.classList.contains("is-answer")
      }))
    );
    const values = (["p20", "p40", "p50", "p60", "p70", "p80", "p90"] as const).map(key => WEALTH_THRESHOLDS[key]);
    assert.deepEqual(
      rows.map(row => row.value),
      values.map(value => euros(value)),
      "sette famiglie, le soglie pubblicate"
    );
    assert.deepEqual(
      rows.map(row => row.answer),
      [false, false, true, false, false, false, false],
      "accesa quella di mezzo"
    );
    const longest = must(rows.at(-1), "90ª famiglia").width;
    rows.forEach((row, index) => {
      const value = must(values[index], "soglia");
      assert.ok(Math.abs(row.width / longest - value / WEALTH_THRESHOLDS.p90) < 0.01, `${row.value}: barra in proporzione`);
    });
    assert.equal(await page.locator("main :is(.bar-row, .card-callout, .card-caption)").count(), 0, "nessuna barra, nessun riquadro di testo sotto un disegno");
  }
);

check(
  run,
  "RIC-04",
  "sei domande nell'ordine dei lettori alla cieca, «Domanda n di 6», senza dettaglio «Altre domande» né scheda scura; in fondo «Continua»",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const ids = await page.locator("main :is(#mediana, .thread-step)").evaluateAll(nodes => nodes.map(node => node.id));
    assert.deepEqual(ids, ["mediana", "concentrazione", "quota-2010", "storia", "casa", "soglie"]);
    assert.deepEqual(
      (await textsOf(page.locator("main .thread-question"))).map(text => plain(text)),
      [1, 2, 3, 4, 5, 6].map(n => `Domanda ${n} di 6`)
    );
    assert.deepEqual(
      (await textsOf(page.locator("main .thread-step > h2"))).map(text => plain(text)),
      [
        "Quanto patrimonio ha il 10% più ricco?",
        "E nel 2010 quanto ne aveva?",
        "E la famiglia di mezzo, ha più o meno che nel 2010?",
        "Quanto pesa la casa?",
        "E la tua famiglia, dove si colloca?"
      ]
    );
    assert.equal(await page.locator("main details.page-detail, main .analysis-card-dark").count(), 0);
    assert.equal(await page.locator("p.next-chapter a").getAttribute("href"), "/debito-pubblico");
  }
);

check(
  run,
  "RIC-06",
  "su 100 euro di patrimonio, la parte del 10% più ricco è la stessa nella risposta e nella sua pila; le tre pile hanno 100 monete e sotto ognuna le sue famiglie, una casa per famiglia",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const answer = plain(await page.locator('[data-lead="wealth-top-value"]').innerText());
    assert.equal(answer, `${italian(WEALTH_TOP, 1)} €`);
    const middle = Math.round((100 - WEALTH_TOP - WEALTH_BOTTOM) * 10) / 10;
    const shares = [WEALTH_BOTTOM, middle, WEALTH_TOP];
    assert.ok(Math.abs(WEALTH_TOP + middle + WEALTH_BOTTOM - 100) < 0.05, "le tre parti sommano 100");
    const card = page.locator("#concentrazione");
    await card.locator(".coin-stacks").scrollIntoViewIfNeeded();
    await settle(page);
    const piles = await coinPilesShape(card.locator(".coin-stacks"));
    assertCoinPilesAnswerAt(piles, shares, 2, "RIC-06");
    assert.deepEqual(
      piles.map(pile => plain(pile.figure)),
      shares.map(share => `${italian(share, 1)} €`)
    );
    assert.deepEqual(
      piles.map(pile => plain(pile.name)),
      ["Le 50 famiglie meno ricche", "Le 40 famiglie in mezzo", "Le 10 famiglie più ricche"]
    );
    // Sotto ogni pila le sue famiglie, una casa per ciascuna: righe da dieci, dentro la colonna della pila.
    const homes = await card.locator(".coin-stack").evaluateAll(stacks =>
      stacks.map(stack => {
        const box = stack.getBoundingClientRect();
        const rows = [...stack.querySelectorAll(".coin-who.is-homes > i")].map(row => {
          const rect = row.getBoundingClientRect();
          const size = parseFloat(getComputedStyle(row).maskSize);
          return {
            perRow: size > 0 ? Math.round(100 / size) : 0,
            inside: rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5,
            square: rect.width / rect.height
          };
        });
        return {
          houses: rows.reduce((sum, row) => sum + row.perRow, 0),
          inside: rows.every(row => row.inside),
          square: rows.every(row => Math.abs(row.square - 10) < 0.5)
        };
      })
    );
    assert.deepEqual(
      homes.map(group => group.houses),
      [50, 40, 10],
      "una casa per famiglia: 50, 40 e 10, nello stesso verso della fila delle 100 famiglie"
    );
    assert.ok(
      homes.every(group => group.inside && group.square),
      "le case stanno nella colonna della pila, dieci per riga"
    );
    assert.doesNotMatch(plain(await card.locator(".unit-key").innerText()), /10 famiglie/, "nessuna casa vale dieci famiglie");
    // Che il 40% in mezzo è un calcolo del portale lo dicono i dettagli della scheda.
    assert.match(
      plain((await page.locator("#concentrazione .card-details-body").first().textContent()) ?? ""),
      /il portale la calcola come 100 meno le due quote pubblicate/
    );
  }
);

check(run, "RIC-34", "la quota del 10% più ricco nel 2010 e oggi: due barre su 100, con le quote pubblicate", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  const card = page.locator("#quota-2010");
  const first = must(WEALTH_FIRST.top10Share, "quota del 2010");
  assert.equal(plain(await card.locator('[data-lead="wealth-share-value"]').innerText()), `Da ${italian(first, 1)} a ${italian(WEALTH_TOP, 1)} €`);
  const shares = await card.locator(".scale-bar-track").evaluateAll(tracks =>
    tracks.map(track => {
      const fill = track.querySelector(".scale-bar-fill")?.getBoundingClientRect().width ?? 0;
      return (fill / track.getBoundingClientRect().width) * 100;
    })
  );
  assert.equal(shares.length, 2);
  [first, WEALTH_TOP].forEach((share, index) => {
    assert.ok(Math.abs(must(shares[index], "barra") - share) < 1, `${share}: ${JSON.stringify(shares)}`);
  });
});

check(
  run,
  "RIC-35",
  "casa, conti in banca e resto ogni 100 euro posseduti, per i tre gruppi: tre barre divise in proporzione, e le parti sommano 100",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const card = page.locator("#casa");
    const shares = [["b50"], ["d6", "d7", "d8", "d9"], ["d10"]].map(keys => {
      let housing = 0;
      let total = 0;
      for (const key of keys) {
        const row = must(wealth.groups.find(group => group.key === key)?.years.find(item => item.year === WEALTH_YEAR)?.perHousehold, key);
        housing += must(row.housing, `case ${key}`);
        total += row.totalAssets;
      }
      return (housing / total) * 100;
    });
    const drawn = await card.locator(".scale-bar").evaluateAll(bars =>
      bars.map(bar => {
        const fill = bar.querySelector(".scale-bar-fill")?.getBoundingClientRect().width ?? 0;
        const track = bar.querySelector(".scale-bar-track")?.getBoundingClientRect().width ?? 1;
        const parts = [...bar.querySelectorAll(".scale-bar-parts [data-lead]")].map(part => Number(part.textContent.replace(",", ".")));
        return { parts, width: (fill / track) * 100 };
      })
    );
    assert.equal(drawn.length, 3);
    drawn.forEach((bar, index) => {
      const share = must(shares[index], "quota");
      assert.equal(bar.parts.length, 3);
      assert.ok(Math.abs(bar.width - share) < 1.5, `barra ${bar.width}, quota ${share}`);
      assert.ok(Math.abs(must(bar.parts[0], "casa") - share) <= 0.051, `casa ${bar.parts.join(" ")}, quota ${share}`);
      assert.ok(Math.abs(bar.parts.reduce((sum, part) => sum + part, 0) - 100) < 0.01, bar.parts.join(" "));
    });
  }
);

check(
  run,
  "RIC-10",
  "sotto la prima soglia e sopra l'ultima nessuna posizione più fine: la ricerca dice solo fra le 20 famiglie con meno patrimonio o fra le 10 con più",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const lit = async (): Promise<readonly number[]> =>
      page.locator("#wealth-line .rank-cell").evaluateAll(cells => cells.flatMap((cell, index) => (cell.classList.contains("is-answer") ? [index + 1] : [])));
    const below = await typeWealth(page, "0");
    assert.equal(below, `80 famiglie su 100 hanno di più. La tua è fra le altre 20: hanno fino a ${italian(WEALTH_THRESHOLDS.p20, 0)} euro.`);
    assert.deepEqual(await lit(), [1, 2], "accesi i due quadratini delle 20 famiglie con meno patrimonio");
    const negative = await typeWealth(page, "\u221215.000");
    assert.equal(negative, below, "un patrimonio negativo sta sotto p20");
    const above = await typeWealth(page, "800.000");
    assert.ok(800_000 > WEALTH_THRESHOLDS.p90, "800.000 € sta sopra la soglia p90 dello snapshot");
    assert.equal(above, `90 famiglie su 100 hanno meno. La tua è fra le altre 10: hanno oltre ${italian(WEALTH_THRESHOLDS.p90, 0)} euro.`);
    assert.deepEqual(await lit(), [10], "acceso l'ultimo quadratino");
    for (const result of [below, above]) assert.doesNotMatch(result, /circa|\bp(?:20|40|50|60|70|80|90)\b/, "nessun codice di percentile nella risposta");
  }
);

check(run, "RIC-11", "svuotando il campo non c'è risposta: la scheda chiede di scrivere un importo", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  await typeWealth(page, "200.000");
  const empty = await typeWealth(page, "");
  assert.match(empty, /^Scrivi il patrimonio netto della tua famiglia/);
  assert.equal(await page.locator("#wealth-amount").getAttribute("aria-invalid"), "false");
  assert.equal(await page.locator("#wealth-line .rank-cell.is-answer").count(), 0, "nessun quadratino resta acceso");
});

check(run, "RIC-19", "su una pagina appena aperta premere EN non porta parametri e la pagina inglese resta in cima", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  await page.locator(".lang-toggle a").click();
  await page.waitForURL(url => url.pathname === "/en/ricchezza");
  await waitForData(page);
  assert.equal(new URL(page.url()).search, "");
  assert.equal(await page.evaluate(() => window.scrollY), 0);
});

check(run, "RIC-21", "la frase in cima non promette («Qui puoi vedere…»)", async ({ open }) => {
  const page = await open(WEALTH_PATH);
  assert.doesNotMatch(plain(await page.locator("#ricchezza-intro-answer").innerText()), /Qui puoi|Qui vedi|Qui potrai|scopri|esplora/i);
});

check(
  run,
  "RIC-26",
  "«patrimonio netto» è spiegato in cima con il collegamento al vocabolario; «mediana» e «media» hanno il loro nei dettagli della prima domanda, non nelle schede chiuse",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const source = plain(await page.locator(".home-source").innerText());
    assert.match(source, /patrimonio netto è quello che una famiglia possiede \(case, conti, risparmi\) meno i debiti\. Non è il reddito\./);
    assert.match(source, /Sono stime della Banca d’Italia: possono essere riviste\./);
    for (const word of ["ricchezza-netta", "mediana", "media"])
      assert.equal(await page.locator(`main a.term-link[href="/vocabolario#${word}"]`).count(), 1, word);
    assert.equal(await page.locator('.home-source a.term-link[href="/vocabolario#ricchezza-netta"]').count(), 1);
    for (const word of ["mediana", "media"]) assert.equal(await page.locator(`#mediana-dettagli a.term-link[href="/vocabolario#${word}"]`).count(), 1, word);
    const closed = plain(await page.locator("main").innerText());
    assert.doesNotMatch(closed, /\bmediana\b|\bmedia\b|sperimentali/i, "nelle schede chiuse niente «mediana», «media» né «sperimentali»");
    assert.match(plain((await page.locator("#mediana-dettagli").textContent()) ?? ""), /classifica queste statistiche come sperimentali/);
  }
);

check(
  run,
  "RIC-27",
  "la ricerca dà l'intervallo ufficiale fra due soglie, senza «circa» né un percentile stimato, e accende i suoi quadratini; un patrimonio uguale a una soglia è quella soglia",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const lit = async (): Promise<readonly number[]> =>
      page.locator("#wealth-line .rank-cell").evaluateAll(cells => cells.flatMap((cell, index) => (cell.classList.contains("is-answer") ? [index + 1] : [])));
    const between = await typeWealth(page, italian(WEALTH_THRESHOLDS.p40 + 1_000, 0));
    assert.equal(
      between,
      `40 famiglie su 100 hanno meno. 50 hanno di più. In mezzo ce ne sono 10, con la tua: hanno da ${italian(WEALTH_THRESHOLDS.p40, 0)} a ${italian(WEALTH_THRESHOLDS.p50, 0)} euro.`
    );
    assert.doesNotMatch(between, /circa|\bp(?:20|40|50|60|70|80|90)\b/);
    assert.deepEqual(await lit(), [5], "acceso il quinto quadratino, fra la soglia delle 40 e quella delle 50 famiglie");
    assert.equal(await page.locator("#wealth-search-result .rank-swatch.is-answer").count(), 1, "la riga dice che cosa sono i quadratini accesi");
    const median = await typeWealth(page, italian(WEALTH_MEDIAN, 0));
    assert.equal(median, "50 famiglie su 100 hanno fino a questa cifra. Le altre 50 hanno di più.");
    assert.deepEqual(await lit(), [], "su una soglia nessun quadratino: la cifra sta sul confine fra due");
    const gap = await typeWealth(page, italian(WEALTH_THRESHOLDS.p20 + 1, 0));
    assert.match(
      gap,
      /^20 famiglie su 100 hanno meno\. 60 hanno di più\. In mezzo ce ne sono 20, con la tua:/,
      "fra p20 e p40 la fonte non pubblica una soglia"
    );
    assert.deepEqual(await lit(), [3, 4]);
    // Sotto la fila i tratti dicono le stesse famiglie, ognuno largo quanto le sue: 20, 20 e 60.
    const split = await page.locator("#wealth-line-split .rank-split").evaluateAll(parts =>
      parts.map(part => ({
        text: part.textContent.replace(/\s+/g, " ").trim(),
        width: part.getBoundingClientRect().width,
        band: part.classList.contains("is-band")
      }))
    );
    assert.deepEqual(
      split.map(part => [part.text, part.band]),
      [
        ["20 con meno", false],
        ["20 con la tua", true],
        ["60 con più", false]
      ]
    );
    const [less, band, more] = split.map(part => part.width);
    assert.ok(less !== undefined && band !== undefined && more !== undefined && Math.abs(less - band) < 2 && more > 2.5 * band, JSON.stringify(split));
    await typeWealth(page, "");
    assert.deepEqual(
      (await page.locator("#wealth-line-split .rank-split").allInnerTexts()).map(text => plain(text)),
      [`50 con meno di ${euros(WEALTH_MEDIAN)}`, "50 con di più"],
      "senza importo i tratti dicono le due metà"
    );
  }
);

check(
  run,
  "RIC-28",
  "scegliere un anno sulla linea della quarta domanda cambia la risposta (dal primo anno a quello scelto) e scrive ?anno=; l'ultimo anno non va nell'indirizzo",
  async ({ open }) => {
    const page = await open(WEALTH_PATH, { width: 1280, height: HEIGHTS[1280] });
    const chart = page.locator('#wealth-history-chart[role="slider"]');
    await chart.scrollIntoViewIfNeeded();
    await chart.focus();
    await page.keyboard.press("Home");
    await settle(page);
    assert.equal(await chart.getAttribute("aria-valuenow"), String(WEALTH_FIRST.year));
    assert.equal(plain(await page.locator('[data-lead="wealth-history-label"]').innerText()), `La famiglia di mezzo: ${WEALTH_FIRST.year}`);
    assert.equal(plain(await page.locator('[data-lead="wealth-history-value"]').innerText()), `${thousands(WEALTH_FIRST.year)} mila €`);
    assert.equal(new URL(page.url()).searchParams.get("anno"), String(WEALTH_FIRST.year));
    const target = 2016;
    for (let step = WEALTH_FIRST.year; step < target; step += 1) await page.keyboard.press("ArrowRight");
    await settle(page);
    assert.equal(plain(await page.locator('[data-lead="wealth-history-label"]').innerText()), `La famiglia di mezzo: dal ${WEALTH_FIRST.year} al ${target}`);
    assert.equal(
      plain(await page.locator('[data-lead="wealth-history-value"]').innerText()),
      `Da ${thousands(WEALTH_FIRST.year)} a ${thousands(target)} mila €`
    );
    assert.equal(new URL(page.url()).searchParams.get("anno"), String(target));
    await page.keyboard.press("End");
    await settle(page);
    assert.equal(new URL(page.url()).searchParams.has("anno"), false, "l'ultimo anno è quello di partenza");
    assert.equal(
      plain(await page.locator('[data-lead="wealth-history-value"]').innerText()),
      `Da ${thousands(WEALTH_FIRST.year)} a ${thousands(WEALTH_REAL_YEAR)} mila €`,
      "con l'ultimo anno la risposta torna quella scritta nell'HTML"
    );
  }
);

check(run, "RIC-36", "il confronto fra due anni quasi uguali dice la differenza in euro interi, mai «−0 mila €»", async ({ open }) => {
  // I due anni con la differenza più piccola: la fonte rivede la serie a ogni edizione, quindi la coppia si cerca nei dati.
  const years = Array.from({ length: WEALTH_REAL_YEAR - WEALTH_FIRST.year + 1 }, (_, index) => WEALTH_FIRST.year + index);
  const closest = years
    .flatMap(from => years.filter(to => to > from).map(to => ({ from, to, delta: Math.round(wealthReal(to) - wealthReal(from)) })))
    .filter(pair => pair.delta !== 0)
    .sort((left, right) => Math.abs(left.delta) - Math.abs(right.delta));
  const { from, to, delta } = must(closest[0], "due anni diversi");
  assert.ok(Math.abs(delta) < 1000, `${from} e ${to} differiscono di ${delta} euro`);
  const page = await open(WEALTH_PATH, { width: 1280, height: HEIGHTS[1280] });
  const chart = page.locator('#wealth-history-chart[role="slider"]');
  await chart.scrollIntoViewIfNeeded();
  await chart.focus();
  await page.keyboard.press("Home");
  for (let year = WEALTH_FIRST.year; year < to; year += 1) await page.keyboard.press("ArrowRight");
  for (let year = to; year > from; year -= 1) await page.keyboard.press("Shift+ArrowLeft");
  await settle(page);
  const text = plain(await page.locator("#storia .step-visual").innerText());
  assert.ok(text.includes(`${from} → ${to}`), text);
  assert.ok(text.includes(`${delta < 0 ? "−" : "+"}${Math.abs(delta)} €`), text);
});

check(run, "RIC-29", "i link della pagina di prima portano alla domanda giusta", async ({ open }) => {
  for (const [path, id] of [
    ["/ricchezza?scene=distribuzione&voce=d10&anno=2015", "concentrazione"],
    ["/ricchezza#wealth-locator", "soglie"],
    ["/ricchezza?scene=quanto&anno=2015", "storia"]
  ] as const) {
    const page = await open(path, { width: 1280, height: HEIGHTS[1280] });
    await settleScroll(page);
    const url = new URL(page.url());
    assert.equal(url.hash, `#${id}`, `${path}: ${page.url()}`);
    for (const name of ["scene", "voce"]) assert.equal(url.searchParams.has(name), false, `${path}: ${name} esce dall'indirizzo`);
    const top = await page.locator(`#${id}`).evaluate(element => element.getBoundingClientRect().top);
    assert.ok(top > -10 && top < 400, `${path}: la domanda è in vista (${Math.round(top)} px)`);
    if (id === "storia") assert.equal(await page.locator("#wealth-history-chart").getAttribute("aria-valuenow"), "2015", "l'anno della mediana resta");
    if (id === "concentrazione") assert.equal(url.searchParams.has("anno"), false, "l'anno di un'altra scheda esce");
  }
});

check(
  run,
  "RIC-30",
  "un testo che non è un importo: la ricerca lo dice e il campo è aria-invalid; il patrimonio scritto non entra nell'indirizzo",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const invalid = await typeWealth(page, "tanti");
    assert.match(invalid, /^Questo non è un importo/);
    assert.equal(await page.locator("#wealth-amount").getAttribute("aria-invalid"), "true");
    await typeWealth(page, "250.000");
    assert.doesNotMatch(page.url(), /250/, "il patrimonio non è nell'indirizzo");
  }
);

for (const width of WIDTHS) {
  check(run, "RIC-31", `a ${width} px nessuno scorrimento di lato e nessun errore in console, anche con i dettagli aperti`, async ({ open }) => {
    const page = await open(WEALTH_PATH, { width, height: HEIGHTS[width] });
    await openAllDetails(page);
    await settle(page);
    assert.equal((await horizontalOverflow(page)).overflows, false);
    assert.deepEqual(await consoleErrors(page), []);
  });
}

toConfirm(run, "RIC-32", "senza wealth.json la ricerca e il grafico dicono che non sono disponibili", async ({ open, observe }) => {
  const page = await open(WEALTH_PATH, { prepare: target => blockSnapshot(target, "wealth"), waitForData: false });
  await page.waitForFunction(() => document.querySelector("#wealth-search")?.getAttribute("aria-busy") === null);
  const result = plain(await page.locator("#wealth-search-result").innerText());
  observe("ricerca", result);
  assert.match(result, /ricerca non è disponibile/);
  assert.equal(await page.locator("#wealth-search").getAttribute("aria-busy"), null);
});

check(
  run,
  "RIC-33",
  "una sola linea, tolti gli aumenti dei prezzi, detto sopra il disegno; accanto ai valori come pubblicati nella tabella dei dettagli, nessuna stima per il 2026",
  async ({ open }) => {
    const page = await open(WEALTH_PATH);
    const card = page.locator("#storia");
    assert.equal(await card.locator(".line-key").count(), 0, "una sola linea: nessuna legenda");
    assert.match(plain(await card.locator('[data-lead="wealth-history-unit"]').innerText()), /^Euro del 2025: gli aumenti dei prezzi sono già tolti/);
    assert.equal(await card.locator("[role=slider]").first().getAttribute("aria-valuemax"), "2025");
    const details = card.locator("article > details.card-details");
    await details.locator(":scope > summary").click();
    assert.match(plain(await details.locator('[data-lead="wealth-real-note"]').innerText()), /Calcolo del portale.*ISTAT.*2025/);
    const table = details.locator('[data-wealth-table="history"]');
    const headers = (await table.locator("thead th").allInnerTexts()).map(text => plain(text));
    assert.deepEqual(headers, ["Periodo", "In euro di ogni anno", "Tolti gli aumenti dei prezzi (euro del 2025)"]);
    const first = table.locator("tbody tr").filter({ has: page.getByText("2010", { exact: true }) });
    assert.match(
      plain(await first.innerText()),
      new RegExp(`${escapeRegExp(italian(must(WEALTH_FIRST.medianWealth, "mediana 2010"), 0))}.*${escapeRegExp(italian(wealthReal(WEALTH_FIRST.year), 0))}`)
    );
    const latest = table.locator("tbody tr").filter({ hasText: "2026" });
    assert.match(plain(await latest.innerText()), /n\.d\./, "senza indice annuo il 2026 non ha un valore rivalutato");
    assert.ok(!plain(await latest.innerText()).includes(italian(wealthReal(WEALTH_FIRST.year), 0)));
  }
);
