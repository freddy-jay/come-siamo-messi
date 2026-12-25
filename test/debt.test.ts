import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEurostatCsv } from "../scripts/sync-households.ts";
import {
  BANCA_ITALIA_HOST,
  SOURCE_DATASETS,
  mergeYearRows,
  buildSnapshot,
  latestOrPreviousMonth,
  parseMonthlyDebt,
  validateMonthlyDebt
} from "../scripts/sync-debt.ts";
import {
  isDebtSnapshot,
  isEuropeDebtSnapshot,
  isStateAccountSnapshot,
  type DebtSnapshot,
  type DebtInstrumentsRow,
  type DebtHoldersRow,
  type DebtMaturityRow
} from "../src/site/types.ts";
import {
  debtClasses,
  debtEducationComparison,
  debtHead,
  debtHeights,
  debtHistory,
  debtHolders,
  debtInstruments,
  debtInterest,
  debtLatestMonth,
  debtMaturity,
  type DebtPageData,
  debtStock,
  debtStockTable,
  debtTexts,
  debtWidths,
  HOLDER_PILES,
  ROLL_COINS,
  YEAR_OF_GDP
} from "../src/site/debt-model.ts";
import { debtShareNote } from "../src/site/chart-notes.ts";
import { EN } from "../src/site/i18n/en.ts";
import { compactMoney, moneyFormatters, translator } from "../src/site/leads.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { escapeRegExp } from "./regexp-helpers.ts";
import { monthlyDebtBody } from "./fixtures/monthly-debt.ts";
import { SITE_DOMAIN, SITE_ORIGIN } from "../scripts/site.ts";

function closeEnough(left: number, right: number): boolean {
  // Eurostat pubblica i valori arrotondati al milione di euro (MIO_EUR): dopo la
  // conversione in euro, la somma delle componenti può discostarsi dal totale per
  // arrotondamento di origine, non per un errore di ricostruzione.
  return Math.abs(left - right) <= Math.max(2_000_000, Math.abs(left) * 1e-6);
}

// Lo snapshot su disco ha colonne di composizione (per strumento, per detentore, per
// scadenza) che possono mancare per un anno: mergeYearRows aggiunge una colonna solo
// quando la serie Eurostat ha quell'anno. Il tipo condiviso in src/site/types.ts le
// dichiara sempre presenti (il sito, una volta caricato lo snapshot, non deve mostrare un
// buco silenzioso); qui, per verificare la ricostruzione, servono facoltative com'è la
// realtà dei dati — vedi missingSharedTypes nel report.
type PartialInstrumentsRow = Omit<DebtInstrumentsRow, "securities" | "loans" | "currencyDeposits"> & {
  readonly securities?: number;
  readonly loans?: number;
  readonly currencyDeposits?: number;
};

type PartialHoldersRow = Omit<DebtHoldersRow, "centralBank" | "otherBanks" | "otherFinancial" | "householdsOther" | "nonFinancialCorp" | "restOfWorld"> & {
  readonly centralBank?: number;
  readonly otherBanks?: number;
  readonly otherFinancial?: number;
  readonly householdsOther?: number;
  readonly nonFinancialCorp?: number;
  readonly restOfWorld?: number;
};

type PartialMaturityRow = Omit<DebtMaturityRow, "upTo1" | "y1to5" | "y5to10" | "y10to30" | "over30"> & {
  readonly upTo1?: number;
  readonly y1to5?: number;
  readonly y5to10?: number;
  readonly y10to30?: number;
  readonly over30?: number;
};

// Restringe l'array a "tutti i valori presenti": .some(v => v == null) non fa restringere
// TypeScript sugli elementi, un predicato dedicato sì.
function allDefined(values: readonly (number | undefined)[]): values is readonly number[] {
  return values.every(value => value != null);
}

const SAMPLE_CSV = [
  "DATAFLOW,LAST UPDATE,freq,unit,sector,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
  "ESTAT:GOV_10DD_EDPT1(1.0),22/04/26 11:00:00,A,MIO_EUR,S13,GD,IT,2024,2967004.1,,",
  "ESTAT:GOV_10DD_EDPT1(1.0),22/04/26 11:00:00,A,MIO_EUR,S13,GD,IT,2025,3095887.6,,"
].join("\n");

void test("parseEurostatCsv (condivisa con households) legge le serie del debito pubblico", () => {
  const rows = parseEurostatCsv(SAMPLE_CSV);
  assert.deepEqual(rows, [
    { year: 2024, value: 2967004.1, flag: null },
    { year: 2025, value: 3095887.6, flag: null }
  ]);
});

void test("mergeYearRows unisce colonne per anno senza inventare zeri per gli anni mancanti", () => {
  const merged = mergeYearRows({
    euro: { 2024: { value: 2967004100000, flag: null }, 2025: { value: 3095887600000, flag: "p" } },
    gdpShare: { 2025: { value: 137.1, flag: "p" } }
  });
  assert.deepEqual(merged, [
    { year: 2024, euro: 2967004100000 },
    { year: 2025, euro: 3095887600000, gdpShare: 137.1, flags: { euro: "p", gdpShare: "p" } }
  ]);
});

void test("mergeYearRows conserva il flag provvisorio di Eurostat, senza inventarne uno", () => {
  const merged = mergeYearRows({ euro: { 2023: { value: 10, flag: null }, 2024: { value: 20, flag: "p" } } });
  assert.equal(must(merged[0], "merged[0]").flags, undefined, "un anno definitivo non deve portare flag");
  assert.deepEqual(must(merged[1], "merged[1]").flags, { euro: "p" });
});

void test("buildSnapshot copre il periodo dichiarato e cita Eurostat, non BDAP", () => {
  const seriesByMeasure = Object.fromEntries(
    SOURCE_DATASETS.map(item => [
      item.id,
      [
        {
          year: 2022,
          value: item.id.startsWith("instrument") ? 200 : item.id.startsWith("maturity") ? 120 : item.id === "compositionTotal" ? 600 : 100,
          flag: null
        },
        {
          year: 2023,
          value: item.id.startsWith("instrument") ? 220 : item.id.startsWith("maturity") ? 132 : item.id === "compositionTotal" ? 660 : 110,
          flag: null
        }
      ]
    ])
  );
  const snapshot = buildSnapshot(seriesByMeasure, parseMonthlyDebt(monthlyDebtBody()));
  assert.equal(snapshot.coverage.startYear, 2022);
  assert.equal(snapshot.coverage.latestYear, 2023);
  assert.equal(snapshot.source.datasets.length, SOURCE_DATASETS.length);
  for (const dataset of snapshot.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }
});

void test("il debito mensile è l'ultimo mese della serie della Banca d'Italia, in euro", () => {
  const monthly = parseMonthlyDebt(monthlyDebtBody());
  assert.equal(monthly.date, "2026-10-31");
  assert.equal(monthly.euro, 3_252_844_300_000);
  for (const url of [monthly.source.url, monthly.source.apiUrl]) assert.match(new URL(url).hostname, BANCA_ITALIA_HOST);
});

void test("una risposta che non è la serie mensile del debito ferma il sync", () => {
  const october = { data: "2026-10-31 00:00:00", value: "3252844.3" };
  assert.throws(() => parseMonthlyDebt(monthlyDebtBody([october], "ALTRA.SERIE")), SnapshotShapeError);
  assert.throws(() => parseMonthlyDebt(monthlyDebtBody([])), SnapshotShapeError);
  assert.throws(() => parseMonthlyDebt(monthlyDebtBody([{ ...october, value: "" }])), SnapshotShapeError);
  assert.throws(() => parseMonthlyDebt(monthlyDebtBody([{ ...october, data: "2026-10-15 00:00:00" }])), SnapshotShapeError);
});

void test("il debito mensile deve essere recente e della stessa grandezza dello stock", () => {
  const monthly = parseMonthlyDebt(monthlyDebtBody());
  const stock = [{ year: 2025, euro: 3_097_093_300_000, gdpShare: 136.7 }];
  const now = new Date("2026-12-25T00:00:00Z");
  validateMonthlyDebt(monthly, stock, now);
  assert.throws(() => {
    validateMonthlyDebt({ ...monthly, euro: monthly.euro / 1000 }, stock, now);
  }, SnapshotShapeError);
  assert.throws(() => {
    validateMonthlyDebt(monthly, stock, new Date("2027-12-25T00:00:00Z"));
  }, SnapshotShapeError);
});

void test("se la Banca d'Italia non risponde resta il mese di prima, e senza un mese di prima il sync si ferma", async () => {
  const kept = parseMonthlyDebt(monthlyDebtBody());
  const down = (): Promise<never> => Promise.reject(new SnapshotShapeError("api", "la fonte non risponde"));
  assert.equal(await latestOrPreviousMonth(down, () => Promise.resolve(kept)), kept);
  await assert.rejects(
    latestOrPreviousMonth(down, () => Promise.reject(new Error("nessun file"))),
    /la fonte non risponde/
  );
});

void test("la riga dell'ultimo mese dice cifra, mese e fonte, e tace se un fine anno più recente la supera", async () => {
  const debt = { ...(await readDebtSnapshot()), monthly: parseMonthlyDebt(monthlyDebtBody()) };
  assert.equal(
    debtLatestMonth(translator({}), moneyFormatters("it-IT"), "it", debt),
    "A fine ottobre 2026 era 3.252,8\u00a0miliardi di euro: è l’ultimo dato mensile della Banca d’Italia."
  );
  assert.match(debtLatestMonth(translator(EN), moneyFormatters("en-GB"), "en", debt), /^At the end of October 2026 it was €3,252\.8.billion: /);
  const later = { ...debt, stock: [{ year: 2026, euro: 3_200_000_000_000, gdpShare: 137 }] };
  assert.equal(debtLatestMonth(translator({}), moneyFormatters("it-IT"), "it", later), "");
});

async function readDebtSnapshot(): Promise<DebtSnapshot> {
  const path = fileURLToPath(new URL("../public/data/debt.json", import.meta.url));
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isDebtSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot debt.json non nella forma attesa");
  return parsed;
}

void test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const data = await readDebtSnapshot();
  assert.match(new URL(data.source.url).hostname, /(^|\.)ec\.europa\.eu$/);
  assert.ok(data.source.note.toLowerCase().includes("non proviene da bdap"));
  for (const dataset of data.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }

  const seriesList: readonly (readonly { readonly year: number }[])[] = [data.stock, data.compositionTotals, data.instruments, data.holders, data.maturity];
  for (const series of seriesList) {
    const years = series.map(row => row.year);
    assert.deepEqual(
      years,
      [...years].sort((left, right) => left - right)
    );
    assert.equal(new Set(years).size, years.length);
  }
  assert.ok(data.stock.length >= 20);
  assert.ok(data.instruments.length >= 3);

  for (const row of data.stock) {
    assert.ok(row.euro > 500_000_000_000 && row.euro < 5_000_000_000_000, `Stock del debito fuori scala nel ${row.year}: ${row.euro}`);
    assert.ok(row.gdpShare > 50 && row.gdpShare < 250, `Debito/PIL fuori scala nel ${row.year}: ${row.gdpShare}`);
  }

  const instrumentRows: readonly PartialInstrumentsRow[] = data.instruments;
  for (const row of instrumentRows) {
    const totalRow = must(
      data.compositionTotals.find(item => item.year === row.year),
      `totale della composizione ${row.year}`
    );
    if (row.securities == null || row.loans == null || row.currencyDeposits == null) continue;
    assert.ok(closeEnough(totalRow.euro, row.securities + row.loans + row.currencyDeposits), `Composizione per strumento incoerente nel ${row.year}`);
  }

  const holderRows: readonly PartialHoldersRow[] = data.holders;
  for (const row of holderRows) {
    const totalRow = must(
      data.compositionTotals.find(item => item.year === row.year),
      `totale della composizione ${row.year}`
    );
    const values = [row.centralBank, row.otherBanks, row.otherFinancial, row.householdsOther, row.nonFinancialCorp, row.restOfWorld];
    if (!allDefined(values)) continue;
    assert.ok(
      closeEnough(
        totalRow.euro,
        values.reduce((sum: number, value: number) => sum + value, 0)
      ),
      `Composizione per detentore incoerente nel ${row.year}`
    );
  }

  const maturityRows: readonly PartialMaturityRow[] = data.maturity;
  for (const row of maturityRows) {
    const totalRow = must(
      data.compositionTotals.find(item => item.year === row.year),
      `totale della composizione ${row.year}`
    );
    const values = [row.upTo1, row.y1to5, row.y5to10, row.y10to30, row.over30];
    if (!allDefined(values)) continue;
    assert.ok(
      closeEnough(
        totalRow.euro,
        values.reduce((sum: number, value: number) => sum + value, 0)
      ),
      `Composizione per scadenza incoerente nel ${row.year}`
    );
  }
});

// La pagina apre con la domanda del menu e la risposta (lo stock in euro e in % del PIL, scritta
// dal codice) e l'unico «Come pubblicato / Rivalutato a oggi» sotto la frase (D38). Poi tre schede
// leggere: quanto è grande il debito, gli interessi, chi lo possiede; la forma e la durata stanno in
// «Altre domande sul debito», e il confronto europeo sotto. Niente mazzo né ancore sotto la prima
// scheda: sarebbero un secondo modo di navigare la pagina.
// /debito-pubblico sul modello A2: l'apertura con la risposta, poi le quattro domande in fila, e la
// forma e la durata del debito dentro «Altre domande», prima del confronto europeo. Frasi, cifre e
// barre stanno già nell'HTML (scripts/build-leads.ts da src/site/debt-model.ts).
void test("la pagina del debito apre con la risposta e cinque domande che si seguono, sul modello A2", async () => {
  for (const page of ["../public/debito-pubblico.html", "../public/en/debito-pubblico.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(html, /<b id="debito-intro-answer" data-lead="debt">[^<]*\d[^<]*<\/b>/, `${page}: la frase-risposta con la cifra già nell'HTML`);
    assert.match(html, /(?:PIL|GDP) \([^)]+\)/, `${page}: il PIL spiegato fra parentesi nei dettagli`);
    assert.doesNotMatch(html, /id="value-mode-switch"/, `${page}: tutte le cifre sono come pubblicate, nessun interruttore della rivalutazione`);
    const order = ["debito-intro-answer", "quanto-debito", "chi-lo-detiene", "interessi", "tanto", "sempre-cosi", "debt-more", "confronto-europeo"].map(id =>
      html.indexOf(`id="${id}"`)
    );
    assert.ok(!order.includes(-1), `${page}: ${JSON.stringify(order)}`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: le cinque domande in ordine, poi le altre, poi l'Europa`
    );
    assert.equal((html.match(/class="thread-question"/g) ?? []).length, 5, `${page}: cinque domande numerate`);
    assert.equal((html.match(/analysis-card-dark/g) ?? []).length, 1, `${page}: al più una scheda scura`);
    assert.match(
      html,
      /<p class="debt-latest" data-lead="debt-latest">[^<]*\d[^<]*Banca d’Italia[^<]*<\/p>/,
      `${page}: il debito dell'ultimo mese con la sua fonte`
    );
    for (const name of ["debt-stock-key", "debt-holders-value", "debt-interest-value", "debt-history-value", "debt-interest-state", "italy-cost-value"])
      assert.match(html, new RegExp(`data-lead="${name}">[^<]*\\d`), `${page}: ${name} già nell'HTML`);
    // «Il dato parla da sé» (13 dicembre 2026): una forma per domanda, nell'ordine delle domande: due
    // barre sulla stessa scala (dal 14 dicembre, al posto dei due punti), pile di monete (dal 14 dicembre, al posto dei tasselli), una linea, tre barre, una linea. Nessuna riga a barre in vista nelle
    // cinque domande (le righe dei detentori sono il dettaglio delle pile), nessuna avvertenza e
    // nessuna didascalia sotto i disegni: quello che serve sta nel disegno, il resto nei dettagli.
    const thread = html.slice(html.indexOf('id="quanto-debito"'), html.indexOf('id="debt-more"'));
    const forms = ['class="scale-bars is-pair', 'class="coin-stacks has-rolls"', 'id="debt-interest-pa"', 'class="scale-bars"', 'id="debt-history-ratio"'].map(
      mark => thread.indexOf(mark)
    );
    assert.ok(!forms.includes(-1), `${page}: ${JSON.stringify(forms)}`);
    assert.deepEqual(
      forms,
      [...forms].sort((left, right) => left - right),
      `${page}: le cinque forme nell'ordine delle domande`
    );
    for (const id of ["debt-history-ratio", "debt-interest-pa"])
      assert.match(
        html,
        new RegExp(`<div class="stage-echart chart-panel-chart" id="${id}" data-reveal`),
        `${page}: il grafico #${id} nel suo riquadro, entra allo scorrimento`
      );
    assert.doesNotMatch(html, /id="debt-history-euro"|id="debt-interest-state"/, `${page}: un solo grafico per domanda`);
    assert.equal(thread.split('class="card-callout"').length - 1, 0, `${page}: nessuna avvertenza in vista nelle cinque domande`);
    // La sola didascalia è dentro i dettagli della scheda scura: dice che la nota sul grafico è un calcolo del portale.
    const captions = [...thread.matchAll(/class="card-caption"/g)].map(match => match.index);
    assert.equal(captions.length, 1, `${page}: una didascalia sola, quella della nota sul grafico`);
    const noteCaption = must(captions[0], "didascalia della nota");
    assert.ok(
      thread.lastIndexOf('<div class="card-details-body">', noteCaption) > thread.lastIndexOf("</details>", noteCaption),
      `${page}: la didascalia sta nei dettagli, non sotto il disegno`
    );
    assert.equal(thread.split(" data-reveal ").length - 1, 5, `${page}: cinque disegni con data-reveal`);
    assert.match(thread, /<b data-lead="debt-ratio-gap-value">[^<]*\d[^<]*<\/b>/, `${page}: la distanza dall'UE ha la sua cifra sotto la barra dell'Italia`);
    // Le pile portano le parti del totale come euro ogni 100 di debito, senza un secondo totale: quello
    // della composizione è di un'altra pubblicazione Eurostat e in vista sembrava un altro debito.
    assert.equal(thread.split('class="coin-pile"').length - 1, HOLDER_PILES, `${page}: sei pile di monete`);
    assert.match(thread, /data-lead="debt-pile-2-value">(?:[\d.,]+\u00a0€|€[\d.,]+)</, `${page}: sopra ogni pila le sue monete, in euro ogni 100`);
    assert.match(thread, /data-lead-height="debt-pile-1" style="height:calc\([\d.]+ \* var\(--coin\)\)"/, `${page}: una pila è alta quante monete ha`);
    assert.doesNotMatch(thread, /treemap/, `${page}: nessun riquadro a fasce`);
    // Le righe dei detentori, con chi fa parte di ogni gruppo, restano nei dettagli della seconda domanda.
    const holders = thread.slice(thread.indexOf('id="chi-lo-detiene"'), thread.indexOf('id="interessi"'));
    assert.ok(holders.indexOf('class="bar-rows answer-bars"') > holders.indexOf('<details class="card-details">'), `${page}: le righe stanno nei dettagli`);
    assert.equal(holders.split('class="bar-row-more"').length - 1, 6, `${page}: sei gruppi, ognuno con la sua riga che si apre`);
    assert.match(html, /data-debt-table="stock"/, `${page}: il debito in euro di ogni anno nei dettagli della quinta domanda`);
    const moreStart = html.indexOf('<details class="page-detail" id="debt-more">');
    for (const id of ["debt-instruments", "debt-maturity"]) {
      const at = html.indexOf(`id="${id}"`);
      assert.ok(at > moreStart && at < html.indexOf('id="confronto-europeo"'), `${page}: #${id} sta nelle altre domande`);
    }
  }
});

// Il vincolo è che il browser non carichi nulla da terzi: gli asset (src/href di stylesheet)
// devono restare locali. Le citazioni, invece, devono poter puntare alla fonte reale — questa
// pagina è costruita su Eurostat, non su BDAP, e vietarne il link nasconderebbe la provenienza.
void test("il client non carica asset da servizi esterni sulla pagina del debito pubblico", async () => {
  const html = await readFile(new URL("../public/debito-pubblico.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)[^>]*?(?:src|href)="([^"]+)"/g)].map(match => must(match[1], "gruppo src/href"));
  for (const value of loaded) {
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith(`${SITE_ORIGIN}/`);
    assert.ok(local, `asset non locale: ${value}`);
  }
});

void test("la pagina del debito pubblico cita Eurostat, non solo BDAP", async () => {
  const html = await readFile(new URL("../public/debito-pubblico.html", import.meta.url), "utf8");
  // Il JSON-LD (schema.org, le organizzazioni che producono i dati) non è una fonte citata nel testo.
  const externalUrls = (html.replace(/<script type="application\/ld\+json"[^>]*>[^<]*<\/script>/g, "").match(/https:\/\/[^\s"']+/g) ?? []).map(
    value => new URL(value).hostname
  );
  for (const hostname of externalUrls) {
    assert.match(
      hostname,
      new RegExp(`(^|\\.)(rgs\\.mef\\.gov\\.it|ec\\.europa\\.eu|bancaditalia\\.it|${escapeRegExp(SITE_DOMAIN)})$`),
      `fonte non dichiarata: ${hostname}`
    );
  }
  // Il collegamento alla fonte arriva dal componente header/footer condiviso,
  // pilotato dal placeholder: la pagina deve dichiararsi "eurostat".
  assert.match(html, /class="site-header" data-source="eurostat"/);
  assert.match(html, /Eurostat/, "Eurostat va nominata nel testo, non solo nei link");
});

// Il modello A2 della pagina (src/site/debt-model.ts) sugli snapshot veri: le regole di onestà dei
// dati della consegna (docs/design/developer-handoff/data-plan.md, «Stato, PA e interessi»).
async function debtPageData(): Promise<DebtPageData> {
  const read = async (file: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../public/data/${file}`, import.meta.url), "utf8"));
  const [debt, europe, account] = await Promise.all([read("debt.json"), read("europe-debt.json"), read("state-account.json")]);
  if (!isDebtSnapshot(debt) || !isEuropeDebtSnapshot(europe) || !isStateAccountSnapshot(account)) throw new Error("snapshot fuori forma");
  return { debt, europe, account };
}

void test("gli interessi della PA vengono da Eurostat D41PAY consolidato, in euro, senza buchi", async () => {
  const { debt } = await debtPageData();
  const dataset = must(
    debt.source.datasets.find(item => item.id === "interestPaid"),
    "dataset degli interessi"
  );
  assert.equal(dataset.code, "gov_10a_main");
  assert.match(dataset.apiUrl, /\/gov_10a_main\/A\.MIO_EUR\.S13\.D41PAY\.IT\?/);
  const years = debt.interest.map(row => row.year);
  assert.deepEqual(
    years,
    [...years].sort((left, right) => left - right),
    "anni in ordine"
  );
  for (let at = 1; at < years.length; at += 1) assert.equal(years[at], must(years[at - 1], "anno precedente") + 1, "nessun anno mancante");
  for (const row of debt.interest) assert.ok(row.euro > 1_000_000_000, `${row.year}: in euro, non in milioni`);
});

void test("l’anteprima distingue l’anno dei detentori quando lo stock è più recente", async () => {
  const data = await debtPageData();
  const newest = must(data.debt.stock.at(-1), "stock");
  const year = newest.year + 1;
  const later = { ...data, debt: { ...data.debt, stock: [...data.debt.stock, { ...newest, year }] } };
  const t = translator({});
  const formatters = moneyFormatters("it-IT");
  const holders = must(debtHolders(t, formatters, data.debt), "detentori");
  const head = must(debtHead(t, formatters, "it", later), "anteprima");
  assert.ok(head.title.includes(String(year)));
  assert.ok(head.description.includes(`${holders.topShare} a fine ${holders.year}`));
});

void test("la pagina del debito: stesso anno per Italia e UE-27, quote dei detentori che fanno 100, interessi mai sottratti", async () => {
  const data = await debtPageData();
  const t = translator({});
  const formatters = moneyFormatters("it-IT");
  const stock = must(debtStock(t, formatters, data), "domanda 1");
  const latest = must(data.debt.stock.at(-1), "ultimo anno dello stock");
  assert.equal(stock.year, latest.year, "il confronto UE è dello stesso anno dello stock");
  assert.equal(stock.italy, latest.gdpShare, "il punto dell'Italia è la quota di debt.json");
  // Sopra le due barre che cosa misurano e di chi è il debito, non una terza volta la cifra dell'Italia.
  assert.equal(stock.key, `Debito di tutti gli enti pubblici ogni 100\u00a0€ di PIL, fine ${stock.year}.`);
  assert.ok(stock.limit >= Math.max(stock.italy, stock.eu), "i due punti stanno dentro la scala");
  // La distanza è la differenza fra le due quote pubblicate, arrotondata a un decimale, con il segno.
  const gap = Math.round((stock.italy - stock.eu) * 10) / 10;
  assert.equal(stock.gap, `${formatters.decimal.format(Math.abs(gap))}\u00a0€ ${gap > 0 ? "in più" : "in meno"} dell’UE`);
  const widths = must(debtWidths(t, formatters, data), "larghezze");
  const at = (name: string): number => parseFloat(must(widths[name], name));
  // La barra dell'Italia è il pezzo fino al valore più basso dei due più la distanza: qui l'Italia è
  // sopra l'UE, quindi il primo pezzo arriva dove arriva la barra dell'UE.
  assert.ok(stock.italy > stock.eu, "l'Italia sopra l'UE");
  assert.equal(at("debt-ratio-gap-start"), at("debt-ratio-eu"));
  assert.ok(
    Math.abs(at("debt-ratio-gap-start") + at("debt-ratio-gap") - (stock.italy / stock.limit) * 100) < 0.11,
    "la barra dell'Italia finisce al suo valore"
  );
  assert.equal(must(debtClasses(t, formatters, data), "classi")["debt-ratio-strip"], "scale-bars is-pair has-marks");
  // La linea a 100, un anno di PIL: la scala ci arriva sempre, e la linea sta dove sta 100 su quella scala.
  assert.ok(stock.limit >= YEAR_OF_GDP, "la scala arriva almeno a 100");
  assert.ok(Math.abs(at("debt-ratio-year") - (YEAR_OF_GDP / stock.limit) * 100) < 0.051, "la tacca a 100 sulla stessa scala delle barre");
  assert.equal(must(debtTexts(t, formatters, "it", data), "scritte")["debt-ratio-scale-mid"], "100 = PIL", "la linea dice che è il PIL");

  const holders = must(debtHolders(t, formatters, data.debt), "domanda 3");
  const row = must(data.debt.holders.at(-1), "ultimo anno dei detentori");
  const shares = holders.bars.map(bar => Number(must(/^([\d,]+)%/.exec(bar.value)?.[1], bar.value).replace(",", ".")));
  assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 100) < 0.5, `le quote fanno 100: ${shares.join(" + ")}`);
  assert.deepEqual(
    shares,
    [...shares].sort((left, right) => right - left),
    "dal gruppo più grande"
  );
  if (Object.values(row.flags ?? {}).includes("p")) {
    assert.match(holders.caption, /provvisori/, "il dato provvisorio è detto nei dettagli");
    assert.match(holders.note, /possono ancora cambiare/, "e accanto alla risposta, in parole di tutti i giorni");
  }
  // Le pile: ogni gruppo ha la sua, nessun importo perso o contato due volte, e la risposta è la parte
  // del più grande sul totale ufficiale della composizione (calcolo dichiarato accanto alla cifra).
  const piles = holders.piles;
  const lead = must(piles[0], "pila più grande");
  const top = must(lead.keys[0], "gruppo più grande");
  assert.equal(piles.length, HOLDER_PILES, "sei pile");
  assert.ok(
    piles.every(pile => pile.keys.length === 1),
    "nessun gruppo sommato con un altro"
  );
  assert.ok(
    closeEnough(
      holders.total,
      piles.reduce((sum, pile) => sum + pile.value, 0)
    ),
    "le pile coprono il totale della composizione"
  );
  assert.equal(holders.value, `${formatters.decimal.format((row[top] / holders.total) * 100)}\u00a0€`);
  assert.match(holders.note, /^ogni 100\u00a0euro di debito\. Calcolo di questo sito sugli importi Eurostat\./);
  // Una pila è alta quante monete ha, e le monete di tutte le pile sono 100: lo spessore di una moneta
  // lo decide il foglio di stile, uguale per tutte.
  const heights = must(debtHeights(t, formatters, data), "altezze");
  const coins = piles.map((pile, index) => {
    const height = must(/^calc\(([\d.]+) \* var\(--coin\)\)$/.exec(must(heights[`debt-pile-${String(index + 1)}`], "altezza"))?.[1], "monete della pila");
    assert.ok(Math.abs(Number(height) - (pile.value / holders.total) * 100) < 0.006, "le monete sono la parte su 100 del totale");
    return Number(height);
  });
  assert.ok(Math.abs(coins.reduce((sum, count) => sum + count, 0) - 100) < 0.05, `cento monete in tutto: ${coins.join(" + ")}`);
  const classes = must(debtClasses(t, formatters, data), "classi");
  // Sul telefono le pile diventano file coricate sulla stessa linea di base, lunghe quanto le monete.
  assert.equal(classes["debt-piles"], Math.max(...coins) <= ROLL_COINS ? "coin-stacks has-rolls" : "coin-stacks");
  const rolls = must(debtWidths(t, formatters, data), "larghezze");
  coins.forEach((count, index) => {
    assert.equal(
      rolls[`debt-roll-${String(index + 1)}`],
      heights[`debt-pile-${String(index + 1)}`]?.replace("--coin)", "--coin-w)"),
      "fila e pila hanno le stesse monete"
    );
    assert.ok(count >= 0);
  });
  const texts3 = must(debtTexts(t, formatters, "it", data), "scritte");
  piles.forEach((pile, index) => {
    assert.equal(
      classes[`debt-pile-${String(index + 1)}`],
      index === 0 ? "coin-stack is-answer" : "coin-stack",
      "solo la pila più grande ha il colore della risposta"
    );
    // Sopra ogni pila la sua parte del totale ufficiale, la stessa della riga nei dettagli.
    assert.equal(texts3[`debt-pile-${String(index + 1)}-value`], `${formatters.decimal.format((pile.value / holders.total) * 100)}\u00a0€`);
    assert.ok(must(texts3[`debt-pile-${String(index + 1)}-name`], "nome della pila").length > 0);
  });
  assert.doesNotMatch(
    [holders.label, holders.value, holders.note].join(" "),
    new RegExp(escapeRegExp(formatters.decimal.format(holders.total / 1e9))),
    "il totale della composizione non è in vista accanto al debito della prima frase"
  );

  const interest = must(debtInterest(t, formatters, data), "domanda 4");
  assert.equal(interest.value, compactMoney(t, formatters, must(data.debt.interest.at(-1), "ultimo anno").euro));
  assert.match(interest.state, /non un pagamento/, "l'autorizzazione dello Stato non è detta spesa pagata");
  assert.match(interest.state, /non si sottraggono/);
  const texts = must(debtTexts(t, formatters, "it", data), "scritte della pagina");
  assert.doesNotMatch(Object.values(texts).join(" "), /\bha speso\b|\bha pagato\b/, "nessuna previsione detta spesa");
});

void test("la storia del debito: primo e ultimo anno nella risposta, il salto più grande della quota nella nota sul grafico", async () => {
  const { debt } = await debtPageData();
  const t = translator({});
  const formatters = moneyFormatters("it-IT");
  const history = must(debtHistory(t, formatters, debt), "domanda 2");
  const first = must(debt.stock[0], "primo anno");
  const last = must(debt.stock.at(-1), "ultimo anno");
  assert.equal(history.value, `Da ${formatters.decimal.format(first.gdpShare)} a ${formatters.decimal.format(last.gdpShare)}\u00a0€`);
  assert.match(history.label, new RegExp(`dal ${String(first.year)} al ${String(last.year)}$`));
  const steps = debt.stock.slice(1).map((row, at) => ({ year: row.year, change: row.gdpShare - must(debt.stock[at], "anno prima").gdpShare }));
  const largest = steps.reduce((best, step) => (Math.abs(step.change) > Math.abs(best.change) ? step : best));
  const note = must(debtShareNote(t, formatters, debt), "nota sul grafico");
  assert.match(note.text, new RegExp(`^${String(largest.year)}: [+−]`));
  assert.doesNotMatch(`${history.label} ${history.value} ${note.text} ${note.aria}`, /perché|a causa|per colpa|grazie/, "nessuna causa");
  assert.match(note.aria, /calcolo del portale/);
  // Il debito in euro di ogni anno resta nella tabella dei dettagli, dal più recente.
  const table = debtStockTable(t, formatters, debt);
  assert.equal(table.rows.length, debt.stock.length);
  assert.deepEqual(table.rows[0], [
    String(last.year),
    formatters.decimal.format(last.euro / 1_000_000_000),
    `${formatters.decimal.format(last.gdpShare)}\u00a0€`
  ]);
});

void test("forma e durata: le segnalazioni p dell'ultimo anno restano visibili, anche in inglese, e spariscono solo con dati definitivi", async () => {
  const data = await debtPageData();
  const flagged: DebtSnapshot = {
    ...data.debt,
    instruments: data.debt.instruments.map(row => ({ ...row, flags: { securities: "p" } })),
    maturity: data.debt.maturity.map(row => ({ ...row, flags: { upTo1: "p" } }))
  };
  for (const [t, locale, lang, pattern] of [
    [translator({}), "it-IT", "it", /provvisori/],
    [translator(EN), "en-GB", "en", /Provisional/]
  ] as const) {
    const formatters = moneyFormatters(locale);
    for (const [field, model] of [
      ["instruments", debtInstruments],
      ["maturity", debtMaturity]
    ] as const) {
      const source = must(data.debt[field].at(-1), field);
      const provisional = must(model(t, formatters, flagged), field);
      assert.match(provisional.caption, pattern);
      assert.ok(provisional.caption.includes(String(source.year)), "l'anno della segnalazione è quello della riga");
      const definitive: DebtSnapshot = {
        ...data.debt,
        instruments: data.debt.instruments.map(row => ({ ...row, flags: {} })),
        maturity: data.debt.maturity.map(row => ({ ...row, flags: {} }))
      };
      assert.doesNotMatch(must(model(t, formatters, definitive), field).caption, pattern);
      const texts = must(debtTexts(t, formatters, lang, { ...data, debt: flagged }), "scritte");
      assert.equal(texts[`debt-${field}-caption`], provisional.caption, "la didascalia arriva sia al build che al browser");
    }
  }
});

void test("interessi e istruzione: solo autorizzazioni dello stesso anno e bilancio dello Stato, mai interessi PA", async () => {
  const { account } = await debtPageData();
  const t = translator({});
  const formatters = moneyFormatters("it-IT");
  const result = must(debtEducationComparison(t, formatters, account), "confronto");
  const row = must(
    account.series.find(item => item.year === result.year),
    "anno del confronto"
  );
  const total = (code: string): number =>
    Object.values(row.deepDetails.currentSpending)
      .flat()
      .concat(Object.values(row.deepDetails.capitalSpending).flat())
      .filter(item => item.code === code)
      .reduce((sum, item) => sum + item.value, 0);
  assert.equal(result.interest, row.actual.interestSpending);
  assert.equal(result.school, total("022"));
  assert.equal(result.university, total("023"));
  assert.equal(result.education, total("022") + total("023"));
  assert.match(result.answer, /solo bilancio dello Stato autorizza/);
  assert.match(result.answer, /interessi e altri oneri finanziari/);
  assert.doesNotMatch(result.answer, /Eurostat|pagati/);
  const incomplete = { ...row, year: row.year + 1, deepDetails: { taxRevenue: {}, otherRevenue: {}, currentSpending: {}, capitalSpending: {} } };
  assert.equal(
    debtEducationComparison(t, formatters, { ...account, series: [...account.series, incomplete] })?.year,
    row.year,
    "si cerca l'ultimo anno completo per entrambi"
  );
  assert.equal(debtEducationComparison(t, formatters, { ...account, series: [incomplete] }), null, "la mancanza non diventa zero");
});
