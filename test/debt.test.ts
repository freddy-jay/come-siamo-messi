import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEurostatCsv } from "../scripts/sync-households.ts";
import { SOURCE_DATASETS, mergeYearRows, buildSnapshot } from "../scripts/sync-debt.ts";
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
  debtEducationComparison,
  debtHistory,
  debtHolders,
  debtInstruments,
  debtInterest,
  debtMaturity,
  debtStock,
  debtTexts,
  type DebtPageData
} from "../src/site/debt-model.ts";
import { EN } from "../src/site/i18n/en.ts";
import { compactMoney, moneyFormatters, translator } from "../src/site/leads.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";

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
  const snapshot = buildSnapshot(seriesByMeasure);
  assert.equal(snapshot.coverage.startYear, 2022);
  assert.equal(snapshot.coverage.latestYear, 2023);
  assert.equal(snapshot.source.datasets.length, SOURCE_DATASETS.length);
  for (const dataset of snapshot.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }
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
void test("la pagina del debito apre con la risposta e quattro domande che si seguono, sul modello A2", async () => {
  for (const page of ["../public/debito-pubblico.html", "../public/en/debito-pubblico.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(html, /<b id="debito-intro-answer" data-lead="debt">[^<]*\d[^<]*<\/b>/, `${page}: la frase-risposta con la cifra già nell'HTML`);
    assert.match(html, /(?:PIL|GDP) \([^)]+\)/, `${page}: il PIL spiegato fra parentesi la prima volta`);
    assert.doesNotMatch(html, /id="value-mode-switch"/, `${page}: tutte le cifre sono come pubblicate, nessun interruttore della rivalutazione`);
    const order = ["debito-intro-answer", "quanto-debito", "sempre-cosi", "chi-lo-detiene", "interessi", "debt-more", "confronto-europeo"].map(id =>
      html.indexOf(`id="${id}"`)
    );
    assert.ok(!order.includes(-1), `${page}: ${JSON.stringify(order)}`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: le quattro domande in ordine, poi le altre, poi l'Europa`
    );
    assert.equal((html.match(/class="thread-question"/g) ?? []).length, 4, `${page}: quattro domande numerate`);
    assert.equal((html.match(/analysis-card-dark/g) ?? []).length, 1, `${page}: al più una scheda scura`);
    for (const name of ["debt-stock-value", "debt-holders-value", "debt-interest-value", "debt-history-answer", "debt-interest-state"])
      assert.match(html, new RegExp(`data-lead="${name}">[^<]*\\d`), `${page}: ${name} già nell'HTML`);
    for (const id of ["debt-history-euro", "debt-history-ratio", "debt-interest-pa", "debt-interest-state"])
      assert.match(html, new RegExp(`<div class="stage-echart chart-panel-chart" id="${id}"`), `${page}: il grafico #${id} nel suo riquadro`);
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
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith("https://www.comesiamomessi.it/");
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
    assert.match(hostname, /(^|\.)(rgs\.mef\.gov\.it|ec\.europa\.eu|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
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

void test("la pagina del debito: stesso anno per Italia e UE-27, quote dei detentori che fanno 100, interessi mai sottratti", async () => {
  const data = await debtPageData();
  const t = translator({});
  const formatters = moneyFormatters("it-IT");
  const stock = must(debtStock(t, formatters, data), "domanda 1");
  const latest = must(data.debt.stock.at(-1), "ultimo anno dello stock");
  assert.equal(stock.year, latest.year, "il confronto UE è dello stesso anno dello stock");
  assert.equal(stock.bars[0]?.value, `${formatters.decimal.format(latest.gdpShare)}%`, "la barra dell'Italia è la quota di debt.json");
  assert.equal(Math.max(...stock.bars.map(bar => bar.width)), 100, "le due barre sulla stessa scala");

  const holders = must(debtHolders(t, formatters, data.debt), "domanda 3");
  const row = must(data.debt.holders.at(-1), "ultimo anno dei detentori");
  const shares = holders.bars.map(bar => Number(must(/^([\d,]+)%/.exec(bar.value)?.[1], bar.value).replace(",", ".")));
  assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 100) < 0.5, `le quote fanno 100: ${shares.join(" + ")}`);
  assert.deepEqual(
    shares,
    [...shares].sort((left, right) => right - left),
    "dal gruppo più grande"
  );
  if (Object.values(row.flags ?? {}).includes("p")) assert.match(holders.caption, /provvisori/, "il dato provvisorio è detto");

  const interest = must(debtInterest(t, formatters, data), "domanda 4");
  assert.equal(interest.value, compactMoney(t, formatters, must(data.debt.interest.at(-1), "ultimo anno").euro));
  assert.match(interest.state, /non un pagamento/, "l'autorizzazione dello Stato non è detta spesa pagata");
  assert.match(interest.state, /non si sottraggono/);
  const texts = must(debtTexts(t, formatters, "it", data), "scritte della pagina");
  assert.doesNotMatch(Object.values(texts).join(" "), /\bha speso\b|\bha pagato\b/, "nessuna previsione detta spesa");
});

void test("la frase della storia del debito legge il salto più grande della quota sul PIL dalla serie", async () => {
  const { debt } = await debtPageData();
  const history = must(debtHistory(translator({}), moneyFormatters("it-IT"), debt), "domanda 2");
  const steps = debt.stock.slice(1).map((row, at) => ({ year: row.year, change: row.gdpShare - must(debt.stock[at], "anno prima").gdpShare }));
  const largest = steps.reduce((best, step) => (Math.abs(step.change) > Math.abs(best.change) ? step : best));
  assert.match(history.answer, new RegExp(`nel ${largest.year}: [+−]`));
  assert.doesNotMatch(history.answer, /perché|a causa|per colpa|grazie/, "nessuna causa");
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
