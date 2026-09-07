import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseEurostatCsv } from "../scripts/sync-households.ts";
import { SOURCE_DATASETS, mergeYearRows, buildSnapshot } from "../scripts/sync-debt.ts";

function closeEnough(left, right) {
  // Eurostat pubblica i valori arrotondati al milione di euro (MIO_EUR): dopo la
  // conversione in euro, la somma delle componenti può discostarsi dal totale per
  // arrotondamento di origine, non per un errore di ricostruzione.
  return Math.abs(left - right) <= Math.max(2_000_000, Math.abs(left) * 1e-6);
}

const SAMPLE_CSV = [
  "DATAFLOW,LAST UPDATE,freq,unit,sector,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
  "ESTAT:GOV_10DD_EDPT1(1.0),22/04/26 11:00:00,A,MIO_EUR,S13,GD,IT,2024,2967004.1,,",
  "ESTAT:GOV_10DD_EDPT1(1.0),22/04/26 11:00:00,A,MIO_EUR,S13,GD,IT,2025,3095887.6,,"
].join("\n");

test("parseEurostatCsv (condivisa con households) legge le serie del debito pubblico", () => {
  const rows = parseEurostatCsv(SAMPLE_CSV);
  assert.deepEqual(rows, [
    { year: 2024, value: 2967004.1, flag: null },
    { year: 2025, value: 3095887.6, flag: null }
  ]);
});

test("mergeYearRows unisce colonne per anno senza inventare zeri per gli anni mancanti", () => {
  const merged = mergeYearRows({
    euro: { 2024: { value: 2967004100000, flag: null }, 2025: { value: 3095887600000, flag: "p" } },
    gdpShare: { 2025: { value: 137.1, flag: "p" } }
  });
  assert.deepEqual(merged, [
    { year: 2024, euro: 2967004100000 },
    { year: 2025, euro: 3095887600000, gdpShare: 137.1, flags: { euro: "p", gdpShare: "p" } }
  ]);
});

test("mergeYearRows conserva il flag provvisorio di Eurostat, senza inventarne uno", () => {
  const merged = mergeYearRows({ euro: { 2023: { value: 10, flag: null }, 2024: { value: 20, flag: "p" } } });
  assert.equal(merged[0].flags, undefined, "un anno definitivo non deve portare flag");
  assert.deepEqual(merged[1].flags, { euro: "p" });
});

test("buildSnapshot copre il periodo dichiarato e cita Eurostat, non BDAP", () => {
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

test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const data = JSON.parse(await readFile(new URL("../public/data/debt.json", import.meta.url), "utf8"));
  assert.match(new URL(data.source.url).hostname, /(^|\.)ec\.europa\.eu$/);
  assert.ok(data.source.note.toLowerCase().includes("non proviene da bdap"));
  for (const dataset of data.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }

  for (const series of [data.stock, data.instruments, data.holders, data.maturity]) {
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

  for (const row of data.instruments) {
    const stockRow = data.stock.find(item => item.year === row.year);
    if (!stockRow || row.securities == null || row.loans == null || row.currencyDeposits == null) continue;
    assert.ok(closeEnough(stockRow.euro, row.securities + row.loans + row.currencyDeposits), `Composizione per strumento incoerente nel ${row.year}`);
  }

  for (const row of data.holders) {
    const stockRow = data.stock.find(item => item.year === row.year);
    if (!stockRow) continue;
    const values = [row.centralBank, row.otherBanks, row.otherFinancial, row.householdsOther, row.nonFinancialCorp, row.restOfWorld];
    if (values.some(value => value == null)) continue;
    assert.ok(
      closeEnough(
        stockRow.euro,
        values.reduce((sum, value) => sum + value, 0)
      ),
      `Composizione per detentore incoerente nel ${row.year}`
    );
  }

  for (const row of data.maturity) {
    const stockRow = data.stock.find(item => item.year === row.year);
    if (!stockRow) continue;
    const values = [row.upTo1, row.y1to5, row.y5to10, row.y10to30, row.over30];
    if (values.some(value => value == null)) continue;
    assert.ok(
      closeEnough(
        stockRow.euro,
        values.reduce((sum, value) => sum + value, 0)
      ),
      `Composizione per scadenza incoerente nel ${row.year}`
    );
  }
});

test("la pagina del debito pubblico espone il mazzo di domande e il pannello interattivo", async () => {
  const html = await readFile(new URL("../public/debito-pubblico.html", import.meta.url), "utf8");
  assert.match(html, /id="debito"/);
  assert.match(html, /id="value-mode-switch"/);
  assert.match(html, /id="interest-chart"/, "la scheda fissa «Quanto ci costano gli interessi?» deve vivere qui, non più su Analisi");
  assert.match(html, /id="debt-deck"/);
  assert.match(html, /id="debt-playground"/);
  assert.match(html, /id="debt-playground-stage"/);
  assert.match(html, /id="debt-playground-readout"/);
  assert.match(html, /id="debt-playground-source"/);
});

// Il vincolo è che il browser non carichi nulla da terzi: gli asset (src/href di stylesheet)
// devono restare locali. Le citazioni, invece, devono poter puntare alla fonte reale — questa
// pagina è costruita su Eurostat, non su BDAP, e vietarne il link nasconderebbe la provenienza.
test("il client non carica asset da servizi esterni sulla pagina del debito pubblico", async () => {
  const html = await readFile(new URL("../public/debito-pubblico.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)[^>]*?(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  for (const value of loaded) {
    assert.ok(value.startsWith("/") || value.startsWith("data:"), `asset non locale: ${value}`);
  }
});

test("la pagina del debito pubblico cita Eurostat, non solo BDAP", async () => {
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
