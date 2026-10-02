import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEurostatCsv } from "../scripts/sync-households.ts";
import { SOURCE_DATASETS, mergeYearRows, buildSnapshot } from "../scripts/sync-debt.ts";
import { isDebtSnapshot, type DebtSnapshot, type DebtInstrumentsRow, type DebtHoldersRow, type DebtMaturityRow } from "../src/site/types.ts";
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
        { year: 2022, value: 100, flag: null },
        { year: 2023, value: 110, flag: null }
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

  const seriesList: readonly (readonly { readonly year: number }[])[] = [data.stock, data.instruments, data.holders, data.maturity];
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
    const stockRow = data.stock.find(item => item.year === row.year);
    if (!stockRow || row.securities == null || row.loans == null || row.currencyDeposits == null) continue;
    assert.ok(closeEnough(stockRow.euro, row.securities + row.loans + row.currencyDeposits), `Composizione per strumento incoerente nel ${row.year}`);
  }

  const holderRows: readonly PartialHoldersRow[] = data.holders;
  for (const row of holderRows) {
    const stockRow = data.stock.find(item => item.year === row.year);
    if (!stockRow) continue;
    const values = [row.centralBank, row.otherBanks, row.otherFinancial, row.householdsOther, row.nonFinancialCorp, row.restOfWorld];
    if (!allDefined(values)) continue;
    assert.ok(
      closeEnough(
        stockRow.euro,
        values.reduce((sum: number, value: number) => sum + value, 0)
      ),
      `Composizione per detentore incoerente nel ${row.year}`
    );
  }

  const maturityRows: readonly PartialMaturityRow[] = data.maturity;
  for (const row of maturityRows) {
    const stockRow = data.stock.find(item => item.year === row.year);
    if (!stockRow) continue;
    const values = [row.upTo1, row.y1to5, row.y5to10, row.y10to30, row.over30];
    if (!allDefined(values)) continue;
    assert.ok(
      closeEnough(
        stockRow.euro,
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
void test("la pagina del debito apre con la risposta, tre schede leggere e le altre domande in un dettaglio", async () => {
  for (const page of ["../public/debito-pubblico.html", "../public/en/debito-pubblico.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(html, /id="debito"/);
    // La frase-risposta sta già nell'HTML (scripts/build-leads.ts, dalla stessa debtLead del browser),
    // con la cifra: test/leads.test.ts controlla che dica quello che dice debt.json.
    assert.match(html, /<b id="debito-intro-answer" data-lead="debt">[^<]*\d[^<]*<\/b>/, `${page}: la frase-risposta con la cifra già nell'HTML`);
    assert.match(html, /(?:PIL|GDP) \([^)]+\)/, `${page}: il PIL spiegato fra parentesi la prima volta`);
    assert.equal((html.match(/id="value-mode-switch"/g) ?? []).length, 1, `${page}: un solo interruttore degli euro, in testa alla pagina`);
    assert.match(html, /<div class="view-switch value-switch opener-switch" id="value-mode-switch"/, `${page}: l’interruttore sotto la frase d’apertura`);
    assert.doesNotMatch(html, /id="debt-deck"|role="tablist"|class="section-links"/, `${page}: niente mazzo né ancore sotto la prima scheda`);
    assert.doesNotMatch(html, /id="debt-[a-z]+-euro"/, `${page}: nessun interruttore degli euro dentro le schede`);
    for (const id of ["debt-playground", "debt-interest", "debt-holders", "debt-instruments", "debt-maturity"]) {
      assert.match(
        html,
        new RegExp(`<article class="analysis-playground playground-split playground-light" id="${id}"`),
        `${page}: #${id} è una scheda leggera`
      );
      for (const part of ["title", "stage", "readout", "controls", "boundary", "source", "details", "method"])
        assert.match(html, new RegExp(`id="${id}-${part}"`), `${page}: #${id}-${part}`);
    }
    // Le tre schede in vista hanno la risposta già nell'HTML (D33).
    for (const name of ["debt-card", "debt-interest-card", "debt-holders-card"])
      assert.match(html, new RegExp(`data-lead="${name}-value">[^<]*\\d`), `${page}: la risposta di ${name} già nell'HTML`);
    const order = ["debito-intro-answer", "debt-playground", "debt-interest", "debt-holders", "debt-more", "confronto-europeo"].map(id =>
      html.indexOf(`id="${id}"`)
    );
    assert.ok(!order.includes(-1), `${page}: ${JSON.stringify(order)}`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: risposta, stock, interessi, detentori, le altre domande, poi il confronto europeo`
    );
    assert.equal((html.match(/<details class="page-detail"/g) ?? []).length, 1, `${page}: le altre domande stanno in un dettaglio solo`);
    const moreStart = html.indexOf('<details class="page-detail" id="debt-more">');
    const moreEnd = html.indexOf("</details>\n", html.indexOf('id="debt-maturity-details"') + 1);
    for (const id of ["debt-instruments", "debt-maturity"]) {
      const at = html.indexOf(`id="${id}"`);
      assert.ok(at > moreStart && at < html.indexOf('id="confronto-europeo"'), `${page}: #${id} sta nelle altre domande`);
    }
    assert.ok(moreEnd > moreStart, `${page}: il dettaglio delle altre domande si chiude`);
    assert.equal((html.slice(0, moreStart).match(/<article\b/g) ?? []).length, 3, `${page}: tre schede in vista, non di più`);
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
  const externalUrls = (html.match(/https:\/\/[^\s"']+/g) ?? []).map(value => new URL(value).hostname);
  for (const hostname of externalUrls) {
    assert.match(hostname, /(^|\.)(rgs\.mef\.gov\.it|ec\.europa\.eu|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
  }
  // Il collegamento alla fonte arriva dal componente header/footer condiviso,
  // pilotato dal placeholder: la pagina deve dichiararsi "eurostat".
  assert.match(html, /class="site-header" data-source="eurostat"/);
  assert.match(html, /Eurostat/, "Eurostat va nominata nel testo, non solo nei link");
});

// Nella scelta di una scena (e quindi nell'URL, e nel link dell'altra lingua) stanno solo le scelte
// del lettore. E nessuna scheda si prende l'URL perché la si ridisegna: onSelectYear arriva anche
// al solo passaggio del puntatore sul grafico.
void test("le scene del debito non scrivono i valori di partenza nella scelta, e ridisegnare non sposta l'URL", async () => {
  const source = await readFile(new URL("../src/site/app/debt.ts", import.meta.url), "utf8");
  const calls = [...source.matchAll(/debtSelection\(ctx, "[a-z]+"([^)]*)\)/g)];
  assert.equal(calls.length, 5, "una chiamata per scena");
  for (const call of calls) assert.equal(call[1], "", `${call[0]}: i valori di partenza si leggono con un ripiego, non si scrivono nella scelta`);
  assert.doesNotMatch(source, /\.\.\.defaults/, "nessuna scelta nasce dai valori di partenza");
  assert.doesNotMatch(source, /ctx\.state\.debtSceneId\s*=/, "la scheda che racconta l'URL la decidono tocco, fuoco e comandi, non il ridisegno");
});
