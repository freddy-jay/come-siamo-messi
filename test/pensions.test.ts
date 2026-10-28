import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseEurostatCsv } from "../scripts/sync-households.ts";
import {
  SOURCE_DATASETS,
  mergeYearRows,
  buildCohorts,
  buildSnapshot,
  buildWorkersAndPensioners,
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
import { workersBreaks, workersMissing, workersMissingNote, workersRatio } from "../src/site/pensions-model.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";

// Lo snapshot su disco ha colonne (entrate, spesa) che possono mancare per un anno:
// mergeYearRows aggiunge una colonna solo quando la serie Eurostat ha quell'anno. Il tipo
// condiviso in src/site/types.ts le dichiara sempre presenti (il sito, una volta caricato lo
// snapshot, non deve mostrare un buco silenzioso); qui, per verificare la ricostruzione,
// servono facoltative com'è la realtà dei dati — vedi missingSharedTypes nel report.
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

void test("buildCohorts usa la popolazione osservata fino all'ultimo anno rilevato e la previsione da lì in poi", () => {
  const seriesByMeasure: PensionSeriesByMeasure = {
    population65: [
      { year: 2024, value: 765585, flag: null },
      { year: 2025, value: 800944, flag: null }
    ],
    projection65: [
      { year: 2025, value: 801371, flag: null },
      { year: 2026, value: 821171, flag: null }
    ],
    population66: [
      { year: 2024, value: 754012, flag: null },
      { year: 2025, value: 760740, flag: null }
    ],
    projection66: [
      { year: 2025, value: 761200, flag: null },
      { year: 2026, value: 796059, flag: null }
    ],
    population67: [
      { year: 2024, value: 734510, flag: null },
      { year: 2025, value: 748090, flag: null }
    ],
    projection67: [
      { year: 2025, value: 748600, flag: null },
      { year: 2026, value: 755557, flag: null }
    ]
  };
  const cohorts = buildCohorts(seriesByMeasure);
  assert.deepEqual(cohorts, [
    { year: 2024, projected: false, age65: 765585, age66: 754012, age67: 734510 },
    { year: 2025, projected: false, age65: 800944, age66: 760740, age67: 748090 },
    { year: 2026, projected: true, age65: 821171, age66: 796059, age67: 755557 }
  ]);
});

void test("buildSnapshot copre il periodo dichiarato e cita Eurostat, non BDAP", () => {
  const seriesByMeasure: PensionSeriesByMeasure = Object.fromEntries(
    SOURCE_DATASETS.map((item): readonly [string, readonly EurostatObservation[]] => [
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

// La pagina segna sul grafico dei beneficiari un'interruzione di serie solo se Eurostat la
// dichiara: per saperlo il flag deve arrivare nello snapshot. Gli altri flag delle altre tabelle
// restano fuori, come prima.
void test("buildSnapshot tiene i flag di Eurostat sui beneficiari, e solo dove Eurostat li mette", () => {
  const flagFor = (id: string): string | null => (id === "beneficiariesOldAge" ? "b" : id === "expenditureTotal" ? "p" : null);
  const seriesByMeasure: PensionSeriesByMeasure = Object.fromEntries(
    SOURCE_DATASETS.map((item): readonly [string, readonly EurostatObservation[]] => [
      item.id,
      [
        { year: 2022, value: 100, flag: null },
        { year: 2023, value: 110, flag: flagFor(item.id) }
      ]
    ])
  );
  const snapshot = buildSnapshot(seriesByMeasure);
  const [definitive, flagged] = snapshot.beneficiaries;
  assert.equal(must(definitive, "beneficiari 2022").flags, undefined, "un anno senza flag non porta la chiave");
  assert.deepEqual(must(flagged, "beneficiari 2023").flags, { oldAge: "b" });
  const spending = must(snapshot.expenditure[1], "spesa 2023");
  assert.equal("flags" in spending, false, "la spesa non porta flag");
});

// Il rapporto fra occupati e pensionati si calcola solo dove ci sono tutte e due le serie: gli anni
// dell'una restano anche dove l'altra manca, con null e non con uno zero, e il flag di Eurostat
// resta sulla colonna che lo porta. Gli occupati arrivano in migliaia e diventano persone.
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

// Senza un anno in comune la scheda non avrebbe un rapporto da mostrare: la sincronizzazione si
// ferma e lascia in piedi lo snapshot di prima, invece di scriverne uno con la scheda vuota.
void test("buildSnapshot si ferma se occupati e pensionati non hanno nemmeno un anno in comune", () => {
  const seriesByMeasure: PensionSeriesByMeasure = Object.fromEntries(
    SOURCE_DATASETS.map((item): readonly [string, readonly EurostatObservation[]] => [
      item.id,
      item.id === "employed"
        ? [{ year: 2030, value: 23000, flag: null }]
        : [
            { year: 2022, value: 100, flag: null },
            { year: 2023, value: 110, flag: null }
          ]
    ])
  );
  // Il messaggio preciso, non un SnapshotShapeError qualunque: deve fermarsi il controllo sugli anni
  // in comune, non un altro controllo dello snapshot che fallisce per caso con gli stessi dati.
  assert.throws(
    () => buildSnapshot(seriesByMeasure),
    (error: unknown) =>
      error instanceof SnapshotShapeError &&
      error.message === "Nessuna riga completa per gli occupati e i pensionati dello stesso anno: la lettura da Eurostat è incompleta"
  );
});

// La t del sito in italiano, dove il testo sorgente è anche la traduzione: rimette i valori al
// loro posto e basta.
const italian: Translate = (strings, ...values) => strings.reduce((text, part, index) => text + (index ? String(values[index - 1]) : "") + part, "");

// «Confronta due anni» fra un anno col rapporto e uno senza (prima del 2009, il 2025) mostrava un
// riquadro vuoto: ora dice quale serie manca. La stessa frase sta sotto la risposta «n.d.».
void test("il rapporto fra occupati e pensionati dice quale serie manca negli anni senza rapporto", () => {
  const rows: readonly PensionWorkersRow[] = [
    { year: 2008, employed: null, pensioners: 16643396 },
    { year: 2009, employed: 22147000, pensioners: 16591344 },
    { year: 2018, employed: 22333000, pensioners: 15633707, flags: { employed: "b", pensioners: "p", other: "b" } },
    { year: 2025, employed: 23251000, pensioners: null }
  ];
  const [missingEmployed, complete, flagged, missingPensioners] = rows;
  assert.equal(workersMissingNote(italian, rows, 2025), "Per il 2025 il rapporto non si calcola: manca il dato dei pensionati.");
  assert.equal(workersMissingNote(italian, rows, 2008), "Per il 2008 il rapporto non si calcola: manca il dato degli occupati.");
  assert.equal(workersMissingNote(italian, rows, 2030), "Per il 2030 il rapporto non si calcola: manca il dato di tutte e due le serie.");
  assert.equal(workersMissingNote(italian, rows, 2009), "", "un anno col rapporto non ha niente da spiegare");
  assert.deepEqual(workersMissing(missingEmployed), ["employed"]);
  assert.deepEqual(workersMissing(missingPensioners), ["pensioners"]);
  assert.equal(workersRatio(must(complete, "riga 2009")), 22147000 / 16591344);
  assert.equal(workersRatio(must(missingPensioners, "riga 2025")), null, "mai uno zero né una stima al posto del buco");
  // Solo il flag "b" disegna l'interruzione, e solo sulle due colonne della scheda.
  assert.deepEqual(workersBreaks(must(flagged, "riga 2018")), ["employed"]);
});

async function readPensionsSnapshot(): Promise<PensionsSnapshot> {
  const path = fileURLToPath(new URL("../public/data/pensions.json", import.meta.url));
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isPensionsSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot pensions.json non nella forma attesa");
  return parsed;
}

void test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const data = await readPensionsSnapshot();
  assert.match(new URL(data.source.url).hostname, /(^|\.)ec\.europa\.eu$/);
  assert.ok(data.source.note.toLowerCase().includes("non proviene da bdap"));
  for (const dataset of data.source.datasets) {
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
    assert.doesNotMatch(dataset.apiUrl, /rgs\.mef\.gov\.it/);
  }

  for (const series of [data.expenditure, data.receipts, data.beneficiaries]) {
    const years = series.map(row => row.year);
    assert.deepEqual(
      years,
      [...years].sort((left, right) => left - right)
    );
    assert.equal(new Set(years).size, years.length);
  }
  assert.equal(must(data.expenditure[0], "data.expenditure[0]").year >= data.coverage.startYear, true);
  assert.ok(data.expenditure.length >= 10);
  assert.ok(data.cohorts.length >= 10);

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
    // In MIO_NAC (lire al cambio fisso) il 1990 vale circa 90 mld: la soglia bassa è 50 mld, non più 100.
    assert.ok(row.total > 50_000_000_000 && row.total < 1_000_000_000_000, `Spesa pensionistica fuori scala nel ${row.year}: ${row.total}`);
  }

  const observedCohorts = data.cohorts.filter(row => !row.projected);
  const projectedCohorts = data.cohorts.filter(row => row.projected);
  assert.ok(observedCohorts.length > 0, "Manca almeno un anno di coorti osservate");
  assert.ok(projectedCohorts.length > 0, "Manca almeno un anno di coorti previste");
  assert.ok(
    Math.max(...observedCohorts.map(row => row.year)) < Math.min(...projectedCohorts.map(row => row.year)),
    "Le coorti previste devono seguire, non sovrapporsi, a quelle osservate"
  );
});

// Le due serie del rapporto fra occupati e pensionati: persone, non migliaia (gli occupati arrivano
// in THS_PER e devono essere moltiplicati), un anno per riga, null e mai zero dove una serie manca,
// e almeno un anno con tutte e due, perché la scheda ha bisogno di un rapporto da mostrare.
void test("occupati e pensionati nello snapshot sono persone, anno per anno, con almeno un anno in comune", async () => {
  const data = await readPensionsSnapshot();
  const rows = data.workersAndPensioners;
  const years = rows.map(row => row.year);
  assert.deepEqual(
    years,
    [...years].sort((left, right) => left - right)
  );
  assert.equal(new Set(years).size, years.length);
  for (const row of rows) {
    assert.ok(row.employed === null || (row.employed > 18_000_000 && row.employed < 28_000_000), `Occupati fuori scala nel ${row.year}: ${row.employed}`);
    assert.ok(
      row.pensioners === null || (row.pensioners > 12_000_000 && row.pensioners < 20_000_000),
      `Pensionati fuori scala nel ${row.year}: ${row.pensioners}`
    );
    assert.ok(row.employed !== null || row.pensioners !== null, `Una riga senza nessuna delle due serie nel ${row.year}`);
  }
  assert.ok(
    rows.some(row => row.employed !== null && row.pensioners !== null),
    "Nessun anno con occupati e pensionati insieme"
  );
  for (const id of ["employed", "beneficiariesTotal"]) {
    const dataset = data.source.datasets.find(item => item.id === id);
    assert.ok(dataset, `Fonte ${id} mancante`);
    assert.match(new URL(dataset.apiUrl).hostname, /(^|\.)ec\.europa\.eu$/);
  }
});

// La pagina apre con la domanda del menu, la frase-risposta e l'unico «Come pubblicato / Rivalutato a
// oggi» (D38), poi tre schede leggere sempre aperte: la spesa complessiva, quanti occupati ci sono per
// ogni pensionato, da dove arrivano i soldi. La missione del bilancio e le previsioni di popolazione
// restano raggiungibili in «Altre domande sulle pensioni». Niente mazzo né righe di ancore sotto la
// prima scheda: sarebbero un secondo modo di navigare la pagina.
void test("la pagina delle pensioni apre con la risposta e tiene schede e dettagli raggiungibili", async () => {
  for (const page of ["../public/pensioni.html", "../public/en/pensioni.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(html, /id="pensioni"/);
    // La frase-risposta viene dai dati ma è già nell'HTML: la scrive scripts/build-leads.ts dopo ogni
    // sync (test/leads.test.ts controlla che sia quella dello snapshot), e il codice la riscrive uguale.
    assert.match(html, /<b id="pensioni-intro-answer" data-lead="pensions">[^<]*\d[^<]*<\/b>/, `${page}: la frase-risposta, con la cifra, sta già nell'HTML`);
    assert.match(html, /ESSPROS \([^)]+\)/, `${page}: ESSPROS spiegato fra parentesi la prima volta`);
    // D38: il commutatore degli euro sta una volta sola, nella testa della pagina, e nessuna scheda ha
    // il suo.
    assert.equal(html.split('id="value-mode-switch"').length - 1, 1, `${page}: un solo «Come pubblicato / Rivalutato a oggi», in testa`);
    assert.doesNotMatch(html, /id="[a-z-]+-euro"/, `${page}: nessuna scheda ha il suo commutatore degli euro`);
    assert.doesNotMatch(html, /id="pensions-deck"|role="tablist"|class="section-links"/, `${page}: niente mazzo né ancore sotto la prima scheda`);
    for (const id of ["pensions-playground", "pensions-funding", "pensions-workers", "pensions-retirement"]) {
      for (const part of ["title", "stage", "readout", "controls", "boundary", "source", "details", "method"])
        assert.match(html, new RegExp(`id="${id}-${part}"`), `${page}: #${id}-${part}`);
    }
    // Ogni scheda ha un solo dettaglio da aprire: «Dettagli, metodo e fonte» (D38).
    for (const card of html.split('<article class="analysis-playground').slice(1)) {
      const body = card.slice(0, card.indexOf("</article>"));
      assert.equal(body.split("<details").length - 1, 1, `${page}: una scheda, un solo dettaglio`);
      assert.match(body, /<details class="card-details"/, `${page}: il dettaglio della scheda è «Dettagli, metodo e fonte»`);
    }
    assert.doesNotMatch(html, /pensions-pensioners/, `${page}: la scheda dei beneficiari non c'è più (D38)`);
    assert.match(html, /id="pension-chart"/, "la scheda fissa «Quanto stanzia il bilancio dello Stato per le pensioni?» deve vivere qui, non più su Analisi");
    const order = [
      "pensioni-intro-answer",
      "value-mode-switch",
      "pensions-playground",
      "pensions-workers",
      "pensions-funding",
      "pension-more",
      "pension-budget",
      "pensions-retirement"
    ].map(id => html.indexOf(`id="${id}"`));
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: risposta, commutatore, spesa, occupati per pensionato, finanziamento, poi «Altre domande» con bilancio e previsioni`
    );
    assert.ok(!order.includes(-1));
  }
});

// Nella scelta di una scena (e quindi nell'URL, e nel link dell'altra lingua) stanno solo le scelte
// del lettore. Con i valori di partenza scritti nella scelta, il link IT/EN di una pagina mai
// toccata portava ?scene=spend, e quello di chi aveva scelto un anno portava anche ?voce=contributions.
void test("le scene delle pensioni non scrivono i valori di partenza nella scelta del lettore", async () => {
  // La scheda degli occupati sta in un modulo suo (app/pensions-workers.ts): le scene si contano in tutti e due.
  const files = ["../src/site/app/pensions.ts", "../src/site/app/pensions-workers.ts"];
  const source = (await Promise.all(files.map(path => readFile(new URL(path, import.meta.url), "utf8")))).join("\n");
  const calls = [...source.matchAll(/pensionSelection\(ctx, "[a-z]+"([^)]*)\)/g)];
  // Quattro scene: spesa, finanziamento, occupati per pensionato, chi si avvicina.
  assert.equal(calls.length, 4, "una chiamata per scena");
  for (const call of calls) assert.equal(call[1], "", `${call[0]}: i valori di partenza si leggono con un ripiego, non si scrivono nella scelta`);
  assert.doesNotMatch(source, /\.\.\.defaults/, "nessuna scelta nasce dai valori di partenza");
});

// Come per il debito: gli asset restano locali, ma la citazione deve poter puntare alla fonte
// reale. Questa pagina è costruita quasi tutta su Eurostat, non su BDAP.
void test("il client non carica asset da servizi esterni sulla pagina delle pensioni", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(match => must(match[1], "gruppo src/href"));
  for (const value of loaded) {
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith("https://www.comesiamomessi.it/");
    assert.ok(local, `asset non locale: ${value}`);
  }
});

void test("la pagina delle pensioni cita Eurostat, non solo BDAP", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  const externalUrls = (html.match(/https:\/\/[^\s"']+/g) ?? []).map(value => new URL(value).hostname);
  for (const hostname of externalUrls) {
    assert.match(hostname, /(^|\.)(rgs\.mef\.gov\.it|ec\.europa\.eu|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
  }
  // Il collegamento alla fonte arriva dal componente header/footer condiviso,
  // pilotato dal placeholder: la pagina deve dichiararsi "eurostat".
  assert.match(html, /class="site-header" data-source="eurostat"/);
  assert.match(html, /Eurostat/, "Eurostat va nominata nel testo, non solo nei link");
});
