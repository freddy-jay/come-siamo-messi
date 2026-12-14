import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEurostatCsv } from "../scripts/sync-households.ts";
import {
  PENSION_COUNTRIES,
  SOURCE_DATASETS,
  buildCountries,
  buildGdpShare,
  buildSnapshot,
  buildWorkersAndPensioners,
  commonCountryYear,
  mergeYearRows,
  type EurostatObservation,
  type PensionSeriesByMeasure
} from "../scripts/sync-pensions.ts";
import {
  isPensionsSnapshot,
  type PensionsSnapshot,
  type PensionReceiptsRow,
  type PensionExpenditureRow,
  type PensionWorkersRow,
  type Translate
} from "../src/site/types.ts";
import {
  fundingFigures,
  historyFigures,
  mixFigures,
  peopleFigures,
  peopleFlagNote,
  pensionsClasses,
  pensionsTables,
  pensionsTexts,
  pensionsWidths,
  weightFigures
} from "../src/site/pensions-model.ts";
import { translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";

// Lo snapshot su disco ha colonne (entrate, spesa) che possono mancare per un anno:
// mergeYearRows aggiunge una colonna solo quando la serie Eurostat ha quell'anno. Il tipo
// condiviso in src/site/types.ts le dichiara sempre presenti; qui, per verificare la
// ricostruzione, servono facoltative com'è la realtà dei dati.
type PartialReceiptsRow = Omit<PensionReceiptsRow, "total" | "contributions" | "generalGovernment" | "other"> & {
  readonly total?: number;
  readonly contributions?: number;
  readonly generalGovernment?: number;
  readonly other?: number;
};

type PartialExpenditureRow = Omit<PensionExpenditureRow, "total"> & {
  readonly total?: number;
};

function closeEnough(left: number, right: number): boolean {
  // Eurostat pubblica i valori arrotondati al milione di euro (MIO_NAC): dopo la
  // conversione in euro, la somma delle componenti può discostarsi dal totale per
  // arrotondamento di origine, non per un errore di ricostruzione.
  return Math.abs(left - right) <= Math.max(2_000_000, Math.abs(left) * 1e-6);
}

const SAMPLE_CSV = [
  "DATAFLOW,LAST UPDATE,freq,spdepb,spdepm,unit,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
  "ESTAT:SPR_EXP_PENS(1.0),30/07/26 23:00:00,A,TOTAL,TOTAL,MIO_NAC,IT,2021,298337,p,",
  "ESTAT:SPR_EXP_PENS(1.0),30/07/26 23:00:00,A,TOTAL,TOTAL,MIO_NAC,IT,2022,309254,p,",
  "ESTAT:SPR_EXP_PENS(1.0),30/07/26 23:00:00,A,TOTAL,TOTAL,MIO_NAC,IT,2023,,,"
].join("\n");

void test("parseEurostatCsv (condivisa con households) legge le serie ESSPROS", () => {
  const rows = parseEurostatCsv(SAMPLE_CSV);
  assert.deepEqual(rows, [
    { year: 2021, value: 298337, flag: "p" },
    { year: 2022, value: 309254, flag: "p" }
  ]);
});

void test("mergeYearRows unisce colonne per anno senza inventare zeri per gli anni mancanti", () => {
  const merged = mergeYearRows({
    total: { 2021: 592421, 2022: 605113 },
    contributions: { 2022: 298241 }
  });
  assert.deepEqual(merged, [
    { year: 2021, total: 592421 },
    { year: 2022, total: 605113, contributions: 298241 }
  ]);
});

// Un valore plausibile per ogni serie: occupati in migliaia, beneficiari in persone, quote del PIL in
// punti, importi in milioni. Con lo stesso numero dappertutto i beneficiari sarebbero lo 0,1% degli
// occupati, e la sync (giustamente) si fermerebbe.
function plausible(id: string): number {
  if (id.startsWith("employed")) return 20_000;
  if (id.startsWith("beneficiaries")) return 14_000_000;
  if (id.startsWith("gdpShare")) return 15;
  return 100;
}

function seriesFor(
  years: readonly number[],
  value: (id: string) => number = plausible,
  flag: (id: string, year: number) => string | null = () => null
): PensionSeriesByMeasure {
  return Object.fromEntries(
    SOURCE_DATASETS.map((item): readonly [string, readonly EurostatObservation[]] => [
      item.id,
      years.map(year => ({ year, value: value(item.id), flag: flag(item.id, year) }))
    ])
  );
}

void test("buildSnapshot copre il periodo dichiarato, cita Eurostat e scarica i quattro paesi e l'UE-27", () => {
  const snapshot = buildSnapshot(seriesFor([2022, 2023]));
  assert.equal(snapshot.coverage.startYear, 2022);
  assert.equal(snapshot.coverage.latestYear, 2023);
  assert.equal(snapshot.source.datasets.length, SOURCE_DATASETS.length);
  for (const dataset of snapshot.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }
  const keys = SOURCE_DATASETS.map(item => `${item.code}/${item.key}`);
  // Le chiavi verificate sull'API e sulle evidenze della consegna (mockups/arena-a2/evidence/social).
  assert.ok(keys.includes("spr_exp_pens/A.TOTAL.TOTAL.PC_GDP.IT"));
  assert.ok(keys.includes("spr_exp_pens/A.TOTAL.TOTAL.PC_GDP.EU27_2020"));
  for (const geo of PENSION_COUNTRIES) {
    assert.ok(keys.includes(`spr_pns_ben/A.TOTAL.TOTAL.TOTAL.T.PER.${geo}`), `beneficiari ${geo}`);
    assert.ok(keys.includes(`lfsi_emp_a/A.EMP_LFS.T.Y15-64.THS_PER.${geo}`), `occupati ${geo}`);
  }
  assert.ok(!keys.some(key => key.includes("spr_pns_ben") && key.endsWith("EU27_2020")), "nessun totale UE dei beneficiari: non è un riferimento");
  assert.deepEqual(
    snapshot.countries.map(row => row.geo),
    ["IT", "IT", "FR", "FR", "DE", "DE", "ES", "ES"]
  );
});

// La quota sul PIL tiene gli anni di tutte e due le serie: l'UE-27 comincia più tardi, e prima vale
// null, non zero; i flag di Eurostat restano sulla colonna che li porta.
void test("buildGdpShare affianca Italia e UE-27 senza inventare gli anni che mancano", () => {
  const rows = buildGdpShare({
    gdpShareItaly: [
      { year: 2007, value: 13.88, flag: null },
      { year: 2008, value: 14.23, flag: null }
    ],
    gdpShareEu27: [{ year: 2008, value: 11.81, flag: "e" }]
  });
  assert.deepEqual(rows, [
    { year: 2007, italy: 13.88, eu27: null },
    { year: 2008, italy: 14.23, eu27: 11.81, flags: { eu27: "e" } }
  ]);
});

// Gli occupati arrivano in migliaia (THS_PER) e diventano persone, come i beneficiari; i flag stanno
// per colonna; l'anno comune è l'ultimo che hanno tutti e quattro i paesi con tutte e due le serie.
void test("buildCountries porta gli occupati in persone e commonCountryYear sceglie lo stesso anno per tutti", () => {
  const series: PensionSeriesByMeasure = {
    beneficiariesTotal: [
      { year: 2024, value: 15_813_171, flag: null },
      { year: 2025, value: 15_900_000, flag: null }
    ],
    employed: [
      { year: 2024, value: 23_150, flag: null },
      { year: 2025, value: 23_251, flag: null }
    ],
    beneficiariesFR: [{ year: 2024, value: 20_827_881, flag: null }],
    employedFR: [
      { year: 2024, value: 28_420, flag: "d" },
      { year: 2025, value: 28_786, flag: "d" }
    ],
    beneficiariesDE: [{ year: 2024, value: 23_544_875, flag: "e" }],
    employedDE: [{ year: 2024, value: 40_808, flag: null }],
    beneficiariesES: [{ year: 2024, value: 10_380_547, flag: null }],
    employedES: [{ year: 2024, value: 21_300, flag: "d" }]
  };
  const rows = buildCountries(series);
  assert.deepEqual(
    rows.find(row => row.geo === "FR" && row.year === 2024),
    { geo: "FR", year: 2024, beneficiaries: 20_827_881, employed: 28_420_000, flags: { employed: "d" } }
  );
  assert.deepEqual(
    rows.find(row => row.geo === "FR" && row.year === 2025),
    { geo: "FR", year: 2025, beneficiaries: null, employed: 28_786_000, flags: { employed: "d" } },
    "un anno senza beneficiari è null, non zero"
  );
  assert.equal(commonCountryYear(rows), 2024, "il 2025 manca dei beneficiari francesi, tedeschi e spagnoli");
});

// Un occupato rimasto in migliaia darebbe centinaia di beneficiari per occupato: la sync si ferma e la
// scrittura atomica lascia in piedi lo snapshot buono.
void test("buildSnapshot si ferma se beneficiari e occupati non sono sulla stessa scala", () => {
  assert.throws(
    () => buildSnapshot(seriesFor([2023, 2024], id => (id.startsWith("employed") ? 0.02 : plausible(id)))),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("fuori scala")
  );
});

void test("buildSnapshot si ferma se i quattro paesi non hanno nemmeno un anno in comune", () => {
  const series = seriesFor([2023, 2024]);
  const broken: PensionSeriesByMeasure = {
    ...series,
    beneficiariesES: [{ year: 2010, value: 9_000_000, flag: null }],
    employedES: [{ year: 2011, value: 19_000, flag: null }]
  };
  assert.throws(
    () => buildSnapshot(broken),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("tutti e quattro i paesi")
  );
});

// La serie storica di occupati e pensionati conserva anche le osservazioni non confrontabili: gli anni dell'una restano anche dove l'altra manca, con null e non con uno zero.
void test("buildWorkersAndPensioners affianca occupati e pensionati senza inventare gli anni che mancano", () => {
  const rows = buildWorkersAndPensioners({
    employed: [
      { year: 2009, value: 22147, flag: null },
      { year: 2010, value: 21961, flag: "b" }
    ],
    beneficiariesTotal: [
      { year: 2008, value: 16643396, flag: null },
      { year: 2009, value: 16591344, flag: null }
    ]
  });
  assert.deepEqual(rows, [
    { year: 2008, employed: null, pensioners: 16643396 },
    { year: 2009, employed: 22147000, pensioners: 16591344 },
    { year: 2010, employed: 21961000, pensioners: null, flags: { employed: "b" } }
  ]);
});

void test("buildSnapshot si ferma se occupati e pensionati non hanno nemmeno un anno in comune", () => {
  const series = seriesFor([2022, 2023]);
  assert.throws(
    () => buildSnapshot({ ...series, employed: [{ year: 2030, value: 23000, flag: null }] }),
    (error: unknown) =>
      error instanceof SnapshotShapeError &&
      error.message === "Nessuna riga completa per gli occupati e i pensionati dello stesso anno: la lettura da Eurostat è incompleta"
  );
});

// --- Il modello della pagina -------------------------------------------------------------------------
const IT: Translate = translator({});
const ENGLISH: Translate = translator(EN);

async function readPensionsSnapshot(): Promise<PensionsSnapshot> {
  const path = fileURLToPath(new URL("../public/data/pensions.json", import.meta.url));
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isPensionsSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot pensions.json non nella forma attesa");
  return parsed;
}

// I casi della consegna (acceptance.md, «Pensioni»): con i conteggi 2024 delle evidenze
// (mockups/arena-a2/evidence/social/pension-comparison-2024.json: i file si chiamano «2023» ma
// contengono il 2024) il rapporto è IT 68,3, FR 73,3, DE 57,7, ES 48,7 per 100 occupati. Uno snapshot
// costruito con quei numeri deve dare quelle cifre, nello stesso anno per tutti.
void test("beneficiari per 100 occupati: i casi 2024 della consegna, stesso anno, THS_PER convertito", () => {
  const evidence = {
    beneficiaries: { IT: 15_813_171, FR: 20_827_881, DE: 23_544_875, ES: 10_380_547 },
    employmentThousands: { IT: 23_150, FR: 28_420, DE: 40_808, ES: 21_300 }
  } as const;
  const series: PensionSeriesByMeasure = {
    ...seriesFor([2023, 2024]),
    beneficiariesTotal: [{ year: 2024, value: evidence.beneficiaries.IT, flag: null }],
    employed: [{ year: 2024, value: evidence.employmentThousands.IT, flag: null }],
    beneficiariesFR: [{ year: 2024, value: evidence.beneficiaries.FR, flag: null }],
    employedFR: [{ year: 2024, value: evidence.employmentThousands.FR, flag: "d" }],
    beneficiariesDE: [{ year: 2024, value: evidence.beneficiaries.DE, flag: "e" }],
    employedDE: [{ year: 2024, value: evidence.employmentThousands.DE, flag: null }],
    beneficiariesES: [{ year: 2024, value: evidence.beneficiaries.ES, flag: null }],
    employedES: [{ year: 2024, value: evidence.employmentThousands.ES, flag: "d" }]
  };
  const data = buildSnapshot(series);
  const people = must(peopleFigures(data), "il confronto fra paesi");
  assert.equal(people.year, 2024);
  assert.deepEqual(
    people.rows.map(row => [row.geo, row.perHundred.toFixed(1)]),
    [
      ["FR", "73.3"],
      ["IT", "68.3"],
      ["DE", "57.7"],
      ["ES", "48.7"]
    ]
  );
  const texts = must(pensionsTexts(IT, "it-IT", data), "le scritte");
  assert.equal(texts["pens-people-value"], "68,3");
  assert.equal(
    texts["pens-people-note"],
    "Il rapporto è 73,3 in Francia, 57,7 in Germania e 48,7 in Spagna. Rapporto calcolato dal portale fra due conteggi diversi: non dice chi finanzia le pensioni."
  );
  // Flag e non residenti detti nella pagina; il totale UE non è un riferimento; nessun finanziamento.
  const callout = must(texts["pens-people-callout"], "il riquadro");
  assert.match(callout, /31 dicembre/);
  assert.match(callout, /all’estero/);
  assert.match(callout, /Il totale UE non è usato come riferimento/);
  assert.equal(
    peopleFlagNote(IT, "it-IT", people),
    "Note di Eurostat per il 2024: occupati: Francia e Spagna, definizione diversa da quella europea; beneficiari: Germania, dato stimato."
  );
  assert.deepEqual(
    [1, 2, 3, 4].map(index => must(pensionsClasses(data), "le classi")[`pens-people-${String(index)}`]),
    ["bar-row-bar is-context", "bar-row-bar is-answer", "bar-row-bar is-context", "bar-row-bar is-context"]
  );
});

// Ogni cifra si ricalcola qui dallo snapshot, per un'altra strada, e si confronta con quella che la
// pagina scrive.
void test("le risposte della pagina dicono quello che dice lo snapshot", async () => {
  const data = await readPensionsSnapshot();
  const texts = must(pensionsTexts(IT, "it-IT", data), "le scritte");
  const both = data.gdpShare.filter(row => row.italy !== null && row.eu27 !== null);
  const latest = must(both.at(-1), "l'ultimo anno con Italia e UE-27");
  const weight = must(weightFigures(data), "il peso");
  assert.equal(weight.year, latest.year, "Italia e UE-27 nello stesso anno");
  const two = (value: number | null): string => must(value, "quota").toFixed(2).replace(".", ",");
  assert.match(
    must(texts["pens-lead"], "la frase"),
    new RegExp(`^Nel ${latest.year} la spesa per pensioni vale il ${two(latest.italy)}% del PIL in Italia, contro il ${two(latest.eu27)}% nell’UE-27`)
  );
  // La spesa in euro della frase è quella dello stesso anno.
  const spending = must(
    data.expenditure.find(row => row.year === latest.year),
    "spesa dello stesso anno"
  );
  assert.ok(must(texts["pens-lead"], "la frase").includes(`${(spending.total / 1e9).toFixed(1).replace(".", ",")}\u00a0mld\u00a0€`));

  const history = must(historyFigures(data), "la storia");
  const italy = data.gdpShare.filter(row => row.italy !== null);
  assert.equal(history.first.year, must(italy[0], "primo anno").year);
  assert.equal(history.peak.value, Math.max(...italy.map(row => must(row.italy, "quota"))));
  assert.equal(history.above, both.filter(row => must(row.italy, "it") > must(row.eu27, "ue")).length);

  const mix = must(mixFigures(data), "la composizione");
  assert.ok(closeEnough(mix.covered + mix.rest, mix.total), "somma e resto tornano al totale");
  assert.equal(mix.covered, 350_367_000_000, "le sei categorie pubblicate formano il totale 2024");
  assert.equal(mix.rest, 0);
  assert.equal(mix.values.partial, null, "la coincidenza della somma non trasforma PART in zero");
  assert.match(must(texts["pens-mix-missing-note"], "la nota nei dettagli"), /Dato non disponibile: Pensioni parziali/);
  assert.match(must(texts["pens-mix-callout"], "i flag"), /provvisorio/);

  const people = must(peopleFigures(data), "il confronto fra paesi");
  for (const row of people.rows) {
    const source = must(
      data.countries.find(item => item.geo === row.geo && item.year === people.year),
      `${row.geo} ${people.year}`
    );
    assert.equal(row.perHundred, (must(source.beneficiaries, "beneficiari") / must(source.employed, "occupati")) * 100);
  }
  assert.deepEqual(new Set(people.rows.map(row => row.geo)), new Set(["IT", "FR", "DE", "ES"]));

  const funding = must(fundingFigures(data), "il finanziamento");
  assert.ok(Math.abs(funding.shares.contributions + funding.shares.generalGovernment + funding.shares.other - 100) < 0.5);

  // Nessuna causa: le frasi dicono che cosa fanno i dati.
  for (const [key, text] of Object.entries(texts)) assert.doesNotMatch(text, /perché|a causa|per colpa|grazie a|covid|pandemi|crisi|riforma/i, key);
  // Le larghezze stanno fra 0 e 100.
  for (const [key, width] of Object.entries(must(pensionsWidths(data), "le larghezze"))) {
    const value = Number.parseFloat(width);
    assert.ok(value >= 0 && value <= 100, `${key}: ${width}`);
  }
  // Le tabelle hanno una riga per ogni anno della serie, e nessuno zero al posto di un dato che manca.
  const tables = must(pensionsTables(IT, "it-IT", data), "le tabelle");
  assert.equal(tables.history.rows.length, data.gdpShare.length);
  for (const row of tables.history.rows) assert.ok(!row.includes("0,00"), `nessuno zero inventato: ${row.join(" | ")}`);
});

void test("in inglese le scritte sono tradotte, con le stesse cifre", async () => {
  const data = await readPensionsSnapshot();
  const italian = must(pensionsTexts(IT, "it-IT", data), "le scritte");
  const english = must(pensionsTexts(ENGLISH, "en-GB", data), "the texts");
  assert.deepEqual(Object.keys(english), Object.keys(italian));
  assert.match(must(english["pens-lead"], "lead"), /^In \d{4} pension spending is \d+\.\d\d% of GDP in Italy, against \d+\.\d\d% in the EU-27/);
  assert.match(must(english["pens-history-note"], "history"), /^In Italy the share goes from \d+\.\d\d% of GDP in \d{4} to \d+\.\d\d% in \d{4}\./);
});

void test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const data = await readPensionsSnapshot();
  assert.match(new URL(data.source.url).hostname, /(^|\.)ec\.europa\.eu$/);
  assert.ok(data.source.note.toLowerCase().includes("non proviene da bdap"));
  for (const dataset of data.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }
  for (const series of [data.expenditure, data.receipts, data.gdpShare, data.workersAndPensioners]) {
    const years = series.map(row => row.year);
    assert.deepEqual(
      years,
      [...years].sort((left, right) => left - right)
    );
    assert.equal(new Set(years).size, years.length);
  }
  assert.ok(data.expenditure.length >= 10);
  const receiptRows: readonly PartialReceiptsRow[] = data.receipts;
  for (const row of receiptRows) {
    if (row.total == null || row.contributions == null || row.generalGovernment == null || row.other == null) continue;
    assert.ok(
      closeEnough(row.total, row.contributions + row.generalGovernment + row.other),
      `Le entrate del ${row.year} non tornano: ${row.total} vs ${row.contributions + row.generalGovernment + row.other}`
    );
  }
  const expenditureRows: readonly PartialExpenditureRow[] = data.expenditure;
  for (const row of expenditureRows) {
    if (row.total == null) continue;
    // In MIO_NAC (lire al cambio fisso) il 1990 vale circa 90 mld: la soglia bassa è 50 mld.
    assert.ok(row.total > 50_000_000_000 && row.total < 1_000_000_000_000, `Spesa pensionistica fuori scala nel ${row.year}: ${row.total}`);
  }
  for (const row of data.gdpShare) {
    for (const value of [row.italy, row.eu27])
      assert.ok(value === null || (value > 5 && value < 25), `Quota sul PIL fuori scala nel ${row.year}: ${String(value)}`);
  }
  // I conteggi dei paesi sono persone, non migliaia.
  for (const row of data.countries) {
    assert.ok(row.employed === null || row.employed > 1_000_000, `Occupati ${row.geo} ${row.year} in persone`);
    assert.ok(row.beneficiaries === null || row.beneficiaries > 1_000_000, `Beneficiari ${row.geo} ${row.year}`);
  }
  assert.notEqual(commonCountryYear(data.countries), null);
  // Le due serie storiche: persone, un anno per riga, almeno un anno con tutte e due.
  const rows: readonly PensionWorkersRow[] = data.workersAndPensioners;
  for (const row of rows) {
    assert.ok(row.employed === null || (row.employed > 18_000_000 && row.employed < 28_000_000), `Occupati fuori scala nel ${row.year}: ${row.employed}`);
    assert.ok(
      row.pensioners === null || (row.pensioners > 12_000_000 && row.pensioners < 20_000_000),
      `Pensionati fuori scala nel ${row.year}: ${row.pensioners}`
    );
  }
  assert.ok(rows.some(row => row.employed !== null && row.pensioners !== null));
});

// La pagina sul modello A2: la domanda del menu, la risposta, poi le quattro domande nell'ordine della
// consegna e «Altre domande» chiuso, con il finanziamento. Nessun commutatore degli euro: la pagina
// non ha cifre da rivalutare.
void test("la pagina delle pensioni apre con la risposta e segue le quattro domande della consegna", async () => {
  for (const page of ["../public/pensioni.html", "../public/en/pensioni.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(html, /<b id="pensioni-intro-answer" data-lead="pens-lead">[^<]*\d[^<]*<\/b>/, `${page}: la frase-risposta, con la cifra, sta già nell'HTML`);
    assert.match(html, /ESSPROS, [^)]+\)/, `${page}: ESSPROS spiegato fra parentesi la prima volta`);
    assert.doesNotMatch(html, /id="value-mode-switch"|data-value-mode/, `${page}: nessun «Come pubblicato / Rivalutato a oggi»`);
    assert.equal(html.split("<h1").length - 1, 1, `${page}: un h1`);
    const order = ["pensioni-intro-answer", "peso", "storia", "composizione", "persone", "pensioni-altre", "finanziamento"].map(id =>
      html.indexOf(`id="${id}"`)
    );
    assert.ok(!order.includes(-1), `${page}: tutte le ancore`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: peso, storia, composizione, persone, poi «Altre domande» con il finanziamento`
    );
    assert.equal(html.split('class="thread-question"').length - 1, 4, `${page}: quattro domande`);
    assert.doesNotMatch(html, /analysis-card-dark/, `${page}: nessuna scheda scura`);
  }
});

// Come per il debito: gli asset restano locali, ma la citazione deve poter puntare alla fonte
// reale. Questa pagina è costruita su Eurostat, non su BDAP.
void test("il client non carica asset da servizi esterni sulla pagina delle pensioni", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(match => must(match[1], "gruppo src/href"));
  for (const value of loaded) {
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith("https://www.comesiamomessi.it/");
    assert.ok(local, `asset non locale: ${value}`);
  }
});

void test("la pagina delle pensioni cita Eurostat", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  // Il JSON-LD (schema.org, le organizzazioni che producono i dati) non è una fonte citata nel testo.
  const externalUrls = (html.replace(/<script type="application\/ld\+json"[^>]*>[^<]*<\/script>/g, "").match(/https:\/\/[^\s"']+/g) ?? []).map(
    value => new URL(value).hostname
  );
  for (const hostname of externalUrls) {
    assert.match(hostname, /(^|\.)(ec\.europa\.eu|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
  }
  // Il collegamento alla fonte arriva dal componente header/footer condiviso, pilotato dal
  // placeholder: la pagina deve dichiararsi "eurostat".
  assert.match(html, /class="site-header" data-source="eurostat"/);
  assert.match(html, /Eurostat/, "Eurostat va nominata nel testo, non solo nei link");
});

void test("la composizione conserva le sette categorie, gli zeri pubblicati e i mancanti senza arretrare l'anno", () => {
  const data = buildSnapshot({
    ...seriesFor([2020, 2024]),
    expenditurePartial: [{ year: 2020, value: 0, flag: null }],
    expenditureAnticipatedOldAge: [{ year: 2024, value: 37027, flag: "p" }],
    expenditureEarlyReducedCapacity: [{ year: 2024, value: 442, flag: "p" }],
    expenditureEarlyLabourMarket: [{ year: 2024, value: 1504, flag: "p" }]
  });
  assert.equal(data.expenditure.at(-1)?.year, 2024);
  assert.equal(data.expenditure.at(-1)?.partial, null);
  assert.equal(data.expenditure[0]?.partial, 0);
  assert.equal(data.expenditure.at(-1)?.anticipatedOldAge, 37_027_000_000);
  assert.equal(data.expenditure.at(-1)?.earlyReducedCapacity, 442_000_000);
  assert.equal(data.expenditure.at(-1)?.earlyLabourMarket, 1_504_000_000);
  assert.equal(data.expenditure.at(-1)?.flags?.["anticipatedOldAge"], "p");
  assert.equal(data.expenditure.at(-1)?.flags?.["total"], undefined);
});

void test("componenti positive delle pensioni e del finanziamento proseguono dal totale sulla stessa scala", async () => {
  const data = await readPensionsSnapshot();
  const example: PensionsSnapshot = {
    ...data,
    expenditure: [
      {
        year: 2024,
        total: 100,
        oldAge: 40,
        survivors: 20,
        anticipatedOldAge: 15,
        disability: 10,
        earlyLabourMarket: 10,
        earlyReducedCapacity: 5,
        partial: null
      }
    ],
    receipts: [{ year: 2024, total: 100, contributions: 45, generalGovernment: 50, other: 5 }]
  };
  const widths = must(pensionsWidths(example), "larghezze");
  assert.equal(widths["pens-mix-total"], "100%");
  assert.equal(widths["pens-mix-1"], "40%");
  assert.equal(widths["pens-mix-gap-1"], "60%");
  assert.equal(widths["pens-mix-gap-2"], "40%");
  assert.equal(widths["pens-mix-7"], "0%");
  assert.equal(widths["pens-funding-total"], "100%");
  assert.equal(widths["pens-funding-gap-1"], "55%");
  assert.equal(widths["pens-funding-gap-2"], "5%");
  assert.equal(widths["pens-funding-gap-3"], "0%");
  const texts = must(pensionsTexts(IT, "it-IT", example), "testi");
  assert.equal(texts["pens-mix-7-value"], "");
  assert.match(must(pensionsClasses(example)?.["pens-mix-row-7"], "riga senza dato"), /is-missing-row/);
  assert.doesNotMatch(must(texts["pens-mix-1-value"], "prima componente"), /−|^-/);
});
