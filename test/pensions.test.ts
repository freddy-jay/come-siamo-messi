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
  MIX_PILES,
  averageFigures,
  countryFlagNote,
  fundingFigures,
  historyFigures,
  mixFigures,
  mixPiles,
  peopleFigures,
  pensionsClasses,
  pensionsTables,
  pensionsTexts,
  pensionsWidths,
  weightFigures
} from "../src/site/pensions-model.ts";
import { UNIT_COLUMNS, UNIT_ROWS, unitRows } from "../src/site/unit-grid.ts";
import { translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { SITE_DOMAIN, SITE_ORIGIN } from "../scripts/site.ts";
import { escapeRegExp } from "./regexp-helpers.ts";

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
  if (id.startsWith("expenditure")) return 200_000;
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
  // Le chiavi verificate sull'API e sulle evidenze della consegna (mockups/arena-a2/evidence/social, nella storia git al commit 7c437415).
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
    employedES: [{ year: 2024, value: 21_300, flag: "d" }],
    expenditureTotal: [
      { year: 1990, value: 90_000, flag: null },
      { year: 2024, value: 350_367, flag: null }
    ],
    expenditureFR: [{ year: 2024, value: 439_728.86, flag: null }],
    expenditureDE: [{ year: 2024, value: 511_927.63, flag: "p" }],
    expenditureES: [{ year: 2024, value: 210_875.25, flag: null }]
  };
  const rows = buildCountries(series);
  assert.deepEqual(
    rows.find(row => row.geo === "FR" && row.year === 2024),
    { geo: "FR", year: 2024, beneficiaries: 20_827_881, employed: 28_420_000, expenditure: 439_728_860_000, flags: { employed: "d" } }
  );
  assert.deepEqual(
    rows.find(row => row.geo === "FR" && row.year === 2025),
    { geo: "FR", year: 2025, beneficiaries: null, employed: 28_786_000, expenditure: null, flags: { employed: "d" } },
    "un anno senza beneficiari è null, non zero"
  );
  assert.deepEqual(rows.find(row => row.geo === "DE")?.flags, { beneficiaries: "e", expenditure: "p" });
  assert.ok(!rows.some(row => row.year === 1990), "un anno con la sola spesa non fa una riga");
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

// Una spesa rimasta in milioni darebbe pochi centesimi al mese per pensionato.
void test("buildSnapshot si ferma se la spesa per pensionato è fuori scala", () => {
  assert.throws(
    () => buildSnapshot(seriesFor([2023, 2024], id => (id === "expenditureDE" ? 0.2 : plausible(id)))),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("Euro al mese per pensionato fuori scala per DE")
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
// (mockups/arena-a2/evidence/social/pension-comparison-2024.json al commit 7c437415: i file si chiamano «2023» ma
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
  // Accanto alla cifra, in parole di tutti i giorni: i due conteggi, e il rapporto è un calcolo del
  // portale. Che una persona possa stare in tutti e due, e che il rapporto non dica come si finanziano le
  // pensioni, lo dicono i dettagli.
  assert.equal(
    texts["pens-people-note"],
    "15,8\u00a0milioni di pensionati e 23,2\u00a0milioni di persone fra 15 e 64\u00a0anni che lavorano. Calcolo di questo sito."
  );
  for (const index of [1, 2, 3, 4]) assert.match(must(texts[`pens-people-${String(index)}-value`], "la cifra del paese"), /^[\d,]+\u00a0pensionati$/);
  // Le note di Eurostat dell'anno stanno in cima ai dettagli della scheda, per esteso: senza, il
  // confronto fra paesi sembrerebbe fra dati omogenei. Le definizioni dei due conteggi le seguono.
  assert.equal(
    countryFlagNote(IT, "it-IT", people, ["employed", "beneficiaries"]),
    "Note di Eurostat per il 2024: occupati: Francia e Spagna, definizione diversa da quella europea; beneficiari: Germania, dato stimato."
  );
  assert.equal(texts["pens-people-flags"], countryFlagNote(IT, "it-IT", people, ["employed", "beneficiaries"]));
  assert.deepEqual(
    [1, 2, 3, 4].map(index => must(pensionsClasses(data), "le classi")[`pens-people-${String(index)}`]),
    ["scale-bar", "scale-bar is-answer", "scale-bar", "scale-bar"]
  );
  // Le barre: il rapporto con un decimale, come la cifra stampata, sulla scala da 0 a 100 persone che lavorano.
  const widths = must(pensionsWidths(data), "le larghezze");
  assert.deepEqual(
    [1, 2, 3, 4].map(index => widths[`pens-people-${String(index)}-fill`]),
    ["73.3%", "68.3%", "57.7%", "48.7%"]
  );
});

// I quadrati di un blocco sono persone contate: tanti quanti il rapporto arrotondato, mai di più dei
// posti del riquadro. Oltre i 100 la pagina non taglia in silenzio: il disegno non si scrive.
void test("unitRows riempie per colonne e si ferma oltre i 100 posti del riquadro", () => {
  assert.equal(UNIT_COLUMNS * UNIT_ROWS, 100);
  for (const value of [0, 0.4, 1, 48.7, 57.7, 68.3, 73.3, 99.5, 100]) {
    const rows = must(unitRows(value), String(value));
    assert.equal(rows.length, UNIT_ROWS);
    assert.equal(
      rows.reduce((sum, count) => sum + count, 0),
      Math.round(value),
      `${String(value)}: tanti quadrati quanti beneficiari`
    );
    assert.ok(Math.max(...rows) - Math.min(...rows) <= 1, "le righe differiscono al più di un quadrato");
    assert.deepEqual(
      rows,
      [...rows].sort((left, right) => right - left),
      "le righe più lunghe in alto"
    );
  }
  assert.equal(unitRows(100.6), null);
  assert.equal(unitRows(Number.NaN), null);
});

// Due casi che lo snapshot di oggi non ha: l'UE-27 stimata nell'ultimo anno (lo è stata nel 2023) e un
// paese con più beneficiari che occupati.
void test("un dato stimato dell'UE-27 è detto nella prima frase, e un rapporto oltre 100 ferma i disegni", async () => {
  const data = await readPensionsSnapshot();
  const latest = must(data.gdpShare.filter(row => row.italy !== null && row.eu27 !== null).at(-1), "ultimo anno comune");
  const estimated: PensionsSnapshot = {
    ...data,
    gdpShare: data.gdpShare.map(row => (row.year === latest.year ? { ...row, flags: { ...row.flags, eu27: "e" } } : row))
  };
  assert.match(must(pensionsTexts(IT, "it-IT", estimated), "le scritte")["pens-lead"] ?? "", /Nell’Unione europea \(UE\) [\d,]+\u00a0euro, una stima\.$/);
  const plain: PensionsSnapshot = {
    ...data,
    gdpShare: data.gdpShare.map(row => (row.year === latest.year ? { ...row, flags: { ...row.flags, eu27: "" } } : row))
  };
  assert.match(
    must(pensionsTexts(IT, "it-IT", plain), "le scritte")["pens-lead"] ?? "",
    /Nell’Unione europea \(UE\) [\d,]+\u00a0euro\.$/,
    "senza nota, nessuna coda"
  );

  const year = must(peopleFigures(data), "persone").year;
  const crowded: PensionsSnapshot = {
    ...data,
    countries: data.countries.map(row =>
      row.year === year && row.geo === "FR" && row.employed !== null ? { ...row, beneficiaries: row.employed * 1.01 } : row
    )
  };
  // Il riquadro da 100 non lo contiene: nessuna larghezza, e build:leads si ferma invece di scrivere
  // una pagina con quadrati tagliati. Le scritte restano: SITO-03 chiede che la frase segua lo snapshot.
  assert.equal(pensionsWidths(crowded), null);
  assert.notEqual(pensionsTexts(IT, "it-IT", crowded), null);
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
  // La spesa in euro della frase è quella dello stesso anno, e viene per prima: così nessuno la legge
  // come il PIL. La quota del PIL è detta in euro ogni 100 euro prodotti, la stessa cifra pubblicata.
  const spending = must(
    data.expenditure.find(row => row.year === latest.year),
    "spesa dello stesso anno"
  );
  assert.match(
    must(texts["pens-lead"], "la frase"),
    new RegExp(
      `^Nel ${latest.year} in Italia si spendono in pensioni ${(spending.total / 1e9).toFixed(1).replace(".", ",")}\u00a0miliardi di euro: ${two(latest.italy)}\u00a0euro ogni 100\u00a0euro che il paese produce in un anno \\(il PIL\\)\\. Nell’Unione europea \\(UE\\) ${two(latest.eu27)}\u00a0euro`
    )
  );
  // Sopra le due barre che cosa misurano, non una terza volta la cifra dell'Italia.
  assert.equal(texts["pens-weight-key"], `${latest.year}: euro in pensioni ogni 100\u00a0euro di PIL. Tutte le pensioni, non solo quelle pagate dallo Stato.`);
  assert.equal(texts["pens-weight-it-value"], `${two(latest.italy)}\u00a0€`);
  assert.equal(texts["pens-weight-eu-value"], `${two(latest.eu27)}\u00a0€`);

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
  // I flag di Eurostat detti a parole accanto alla cifra: «provvisorio» è «può ancora cambiare».
  assert.match(must(texts["pens-mix-note"], "i flag"), /Dati che possono ancora cambiare\.$/);
  assert.match(must(texts["pens-mix-sum-note"], "la somma nei dettagli"), /Le 6 categorie disponibili sommano il totale/);
  // Le parti: la più grande è la categoria più grande, e tutte insieme sono la somma pubblicata; la
  // cifra scritta come risposta sono i suoi euro ogni 100 del totale ufficiale, detta calcolo.
  const piles = must(mixPiles(mix), "le pile");
  assert.deepEqual(must(piles[0], "la pila più grande").keys, ["oldAge"]);
  assert.equal(
    piles.reduce((sum, pile) => sum + pile.value, 0),
    mix.covered,
    "nessun importo perso o contato due volte"
  );
  assert.ok(piles.length <= MIX_PILES);
  assert.ok(!piles.some(pile => pile.keys.includes("partial")), "una categoria non pubblicata non ha pila");
  assert.equal(texts["pens-mix-value"], `${((must(mix.values.oldAge, "vecchiaia") / mix.total) * 100).toFixed(1).replace(".", ",")}\u00a0€`);
  assert.equal(texts["pens-mix-1-value"], texts["pens-mix-value"], "accanto alla barra la stessa cifra della risposta");
  assert.match(
    must(texts["pens-mix-note"], "la frase"),
    /^ogni 100\u00a0euro di pensioni, la parte più grande\. Calcolo di questo sito: [\d,]+\u00a0miliardi di euro su [\d,]+\./
  );
  // Le barre portano il nome di chi riceve la pensione, non la parola della fonte: nessuna glossa
  // sotto il disegno. Il nome ufficiale resta nella tabella dei dettagli, con il codice di Eurostat.
  assert.equal(texts["pens-mix-1-name"], "A chi ha raggiunto l’età della pensione");
  assert.equal(texts["pens-mix-2-name"], "Ai familiari di chi è morto");
  const official = must(pensionsTables(IT, "it-IT", data), "le tabelle").mix.rows.map(row => row[0]);
  for (const name of ["Vecchiaia (OLD)", "Superstiti (SRV)", "Pensioni anticipate (AOLD)"]) assert.ok(official.includes(name), `nei dettagli: ${name}`);
  // Le barre stanno sulla scala da 0 a 100 euro di pensioni, senza minimo: la loro somma è il totale.
  const mixWidths = must(pensionsWidths(data), "le larghezze");
  const euros = [1, 2, 3, 4, 5].reduce((sum, index) => sum + Number.parseFloat(must(mixWidths[`pens-mix-${String(index)}-fill`], "barra")), 0);
  assert.ok(Math.abs(euros - 100) < 0.3, `le sei categorie formano il totale: 100 euro in tutto, ${String(euros)}`);
  // La distanza della prima domanda: il tratto comincia al punto più basso e arriva al più alto.
  const drawn = must(pensionsWidths(data), "le larghezze");
  const at = (key: string): number => Number.parseFloat(must(drawn[key], key));
  // La barra dell'Italia è il pezzo fino alla quota più bassa delle due più la distanza: oggi l'Italia è
  // sopra l'UE, quindi il primo pezzo arriva dove arriva la barra dell'UE, e la distanza è piena.
  assert.ok(weight.italy > weight.eu, "l'Italia sopra l'UE");
  assert.equal(at("pens-weight-gap-start"), at("pens-weight-eu"));
  assert.ok(at("pens-weight-gap") > 0 && at("pens-weight-gap-start") + at("pens-weight-gap") <= 100);
  // Il binario da 0 a 100 euro di PIL, lo stesso di /pressione-fiscale e /europa: ogni barra è lunga
  // quanto i suoi euro su 100.
  assert.equal(texts["pens-weight-scale-high"], "100\u00a0€");
  assert.ok(Math.abs(at("pens-weight-eu") - weight.eu) <= 0.05, "la barra dell'UE è lunga i suoi euro su 100");
  assert.ok(Math.abs(at("pens-weight-gap-start") + at("pens-weight-gap") - weight.italy) <= 0.1, "la barra dell'Italia è lunga i suoi euro su 100");
  assert.equal(must(pensionsClasses(data), "le classi")["pens-weight-strip"], "scale-bars is-pair has-marks");
  // La cifra sotto la barra dell'Italia: la differenza fra le due quote pubblicate, a parole.
  assert.equal(texts["pens-weight-gap-value"], `${(weight.italy - weight.eu).toFixed(2).replace(".", ",")}\u00a0€ in più dell’UE`);

  const people = must(peopleFigures(data), "il confronto fra paesi");
  for (const row of people.rows) {
    const source = must(
      data.countries.find(item => item.geo === row.geo && item.year === people.year),
      `${row.geo} ${people.year}`
    );
    assert.equal(row.perHundred, (must(source.beneficiaries, "beneficiari") / must(source.employed, "occupati")) * 100);
  }
  assert.deepEqual(new Set(people.rows.map(row => row.geo)), new Set(["IT", "FR", "DE", "ES"]));

  // La media al mese: la spesa dell'anno divisa per i pensionati e per 12, stesso anno per i quattro paesi,
  // e per l'Italia la stessa spesa della prima domanda.
  const average = must(averageFigures(data), "la media");
  for (const row of average.rows) {
    const source = must(
      data.countries.find(item => item.geo === row.geo && item.year === average.year),
      `${row.geo} ${average.year}`
    );
    assert.ok(Math.abs(row.monthly * 12 * must(source.beneficiaries, "beneficiari") - must(source.expenditure, "spesa")) < 1, row.geo);
  }
  assert.equal(average.italy.expenditure, data.expenditure.find(row => row.year === average.year)?.total);
  assert.deepEqual(
    average.rows.map(row => row.monthly),
    average.rows.map(row => row.monthly).sort((left, right) => right - left)
  );
  assert.equal(must(texts["pens-average-value"], "la media").replace(/[^\d]/g, ""), String(Math.round(average.italy.monthly)));
  assert.match(
    must(texts["pens-average-note"], "la nota"),
    /^È una media, con la tredicesima divisa fra i 12\u00a0mesi: .* l’anno per [\d,]+\u00a0milioni di pensionati\. .*Calcolo di questo sito\.$/
  );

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
  assert.match(
    must(english["pens-lead"], "lead"),
    /^In \d{4} Italy’s pension spending is €\d+\.\d\sbillion, that is \d+\.\d\d\u00a0euros per 100\u00a0euros the country produces in a year \(its GDP\)\. In the European Union \(EU\), \d+\.\d\d\u00a0euros/
  );
  assert.match(must(english["pens-history-note"], "history"), /^Peak in \d{4}: €\d+\.\d\d\. /);
  assert.match(must(english["pens-history-value"], "history"), /^From €\d+\.\d\d to €\d+\.\d\d$/);
  assert.match(must(english["pens-weight-gap-value"], "gap"), /^€\d+\.\d\d (more|less) than the EU$/);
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
// consegna, la quinta (quanto riceve in media un pensionato, dal 22 dicembre 2026) e «Altre domande» chiuso, con il finanziamento. Nessun commutatore degli euro: la pagina
// non ha cifre da rivalutare.
void test("la pagina delle pensioni apre con la risposta e segue le cinque domande", async () => {
  for (const page of ["../public/pensioni.html", "../public/en/pensioni.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(html, /<b id="pensioni-intro-answer" data-lead="pens-lead">[^<]*\d[^<]*<\/b>/, `${page}: la frase-risposta, con la cifra, sta già nell'HTML`);
    assert.match(html, /ESSPROS, [^)]+\)/, `${page}: ESSPROS spiegato fra parentesi la prima volta`);
    assert.doesNotMatch(html, /id="value-mode-switch"|data-value-mode/, `${page}: nessun «Come pubblicato / Rivalutato a oggi»`);
    assert.equal(html.split("<h1").length - 1, 1, `${page}: un h1`);
    const order = ["pensioni-intro-answer", "peso", "storia", "composizione", "persone", "media", "pensioni-altre", "finanziamento"].map(id =>
      html.indexOf(`id="${id}"`)
    );
    assert.ok(!order.includes(-1), `${page}: tutte le ancore`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: peso, storia, composizione, persone, media, poi «Altre domande» con il finanziamento`
    );
    assert.equal(html.split('class="thread-question"').length - 1, 5, `${page}: cinque domande`);
    assert.doesNotMatch(html, /analysis-card-dark/, `${page}: nessuna scheda scura`);
    // «Il dato parla da sé»: una forma diversa per ogni domanda, nell'ordine,
    // e nessuna barra orizzontale nelle quattro domande (restano solo in «Altre domande»).
    const thread = html.slice(html.indexOf('id="peso"'), html.indexOf('id="pensioni-altre"'));
    const forms = ['class="scale-bars is-pair', 'id="pensions-history-chart"', 'class="scale-bars is-tight"', 'class="scale-bars is-share is-tight"'].map(
      mark => thread.indexOf(mark)
    );
    assert.ok(!forms.includes(-1), `${page}: due barre, una linea, una barra per parte, una barra per paese`);
    assert.deepEqual(
      forms,
      [...forms].sort((left, right) => left - right),
      `${page}: le quattro forme nell'ordine delle domande`
    );
    assert.doesNotMatch(thread, /class="bar-row/, `${page}: nessuna barra orizzontale nelle quattro domande`);
    // Nessuna avvertenza e nessuna didascalia sotto i disegni: quello che serve per leggerli sta nel
    // disegno e nelle sue etichette, il resto nei dettagli di ogni scheda.
    assert.equal(thread.split('class="card-callout"').length - 1, 0, `${page}: nessuna avvertenza in vista nelle quattro domande`);
    assert.ok(thread.split('class="card-details"').length - 1 >= 4, `${page}: i dettagli in ogni scheda`);
    assert.match(thread, /<b data-lead="pens-weight-gap-value">[^<]*\d[^<]*<\/b>/, `${page}: la distanza ha la sua cifra sotto la barra dell'Italia`);
    // Dal 14 dicembre 2026 le parti del totale sono barre da zero su una scala da 0 a 100 euro di
    // pensioni: una faccia di moneta intera in cima a ogni pila faceva sembrare grande 0,6 €.
    assert.equal(thread.split('data-lead-width="pens-mix-').length - 1, MIX_PILES, `${page}: cinque barre per le parti`);
    assert.doesNotMatch(thread, /class="coin-stacks/, `${page}: nessuna pila di monete`);
    assert.match(thread, /class="unit-key" data-lead="pens-weight-key">[^<]*100[^<]*<\/p>/, `${page}: sopra le due barre, che cosa misurano`);
    assert.doesNotMatch(
      thread.slice(0, thread.indexOf('id="storia"')),
      /class="playground-answer"/,
      `${page}: la prima scheda non ripete la cifra della frase d'apertura`
    );
    assert.doesNotMatch(thread, /treemap/, `${page}: nessun riquadro di tasselli`);
    assert.equal(thread.split('data-lead-width="pens-people-').length - 1, 4, `${page}: una barra per paese, sulla stessa scala`);
    assert.equal(thread.split('data-lead-width="pens-average-').length - 1, 4, `${page}: una barra per paese, in euro al mese`);
    assert.equal(thread.split('class="unit-grid"').length - 1, 0, `${page}: nessun riquadro di quadratini`);
    assert.match(thread, /<p class="chart-axis-title">[^<]*100[^<]*<\/p>/, `${page}: la scala dice che cosa vale 100`);
    assert.doesNotMatch(thread, /class="card-caption"/, `${page}: nessuna didascalia sotto i grafici`);
    // I disegni entrano allo scorrimento: le due barre, la linea, le barre delle parti, le due file di barre dei paesi.
    assert.equal(thread.split(" data-reveal ").length - 1, 5, `${page}: cinque disegni con data-reveal`);
  }
  // Le definizioni dei due conteggi restano nella pagina, nei dettagli della quarta domanda.
  const italian = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  const people = italian.slice(italian.indexOf('id="persone"'), italian.indexOf('id="pensioni-altre"'));
  for (const rule of [
    /31 dicembre/,
    /all’estero/,
    /media dei quattro trimestri/,
    /Il totale UE non è usato come riferimento/,
    /arrotondati all’unità/,
    /data-lead="pens-people-flags">Note di Eurostat per il \d{4}/
  ])
    assert.match(people, rule);
});

// Come per il debito: gli asset restano locali, ma la citazione deve poter puntare alla fonte
// reale. Questa pagina è costruita su Eurostat, non su BDAP.
void test("il client non carica asset da servizi esterni sulla pagina delle pensioni", async () => {
  const html = await readFile(new URL("../public/pensioni.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(match => must(match[1], "gruppo src/href"));
  for (const value of loaded) {
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith(`${SITE_ORIGIN}/`);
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
    assert.match(hostname, new RegExp(`(^|\\.)(ec\\.europa\\.eu|${escapeRegExp(SITE_DOMAIN)})$`), `fonte non dichiarata: ${hostname}`);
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

void test("i tasselli della composizione seguono gli importi pubblicati, e il finanziamento prosegue dal totale", async () => {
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
  const classes = must(pensionsClasses(example), "classi");
  const texts = must(pensionsTexts(IT, "it-IT", example), "testi");
  // Cento euro: 40 alla categoria più grande, poi 20, 15 e 10; le ultime due categorie (10 + 5)
  // stanno insieme in «Altre pensioni».
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(index => widths[`pens-mix-${String(index)}-fill`]),
    ["40%", "20%", "15%", "10%", "15%"]
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(index => texts[`pens-mix-${String(index)}-name`]),
    ["A chi ha raggiunto l’età della pensione", "Ai familiari di chi è morto", "A chi va in pensione in anticipo", "Invalidità", "Altre pensioni"]
  );
  assert.equal(texts["pens-mix-value"], "40,0\u00a0€");
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(index => classes[`pens-mix-${String(index)}`]),
    ["scale-bar is-answer", "scale-bar", "scale-bar", "scale-bar", "scale-bar"]
  );
  assert.equal(widths["pens-funding-total"], "100%");
  assert.equal(widths["pens-funding-gap-1"], "55%");
  assert.equal(widths["pens-funding-gap-2"], "5%");
  assert.equal(widths["pens-funding-gap-3"], "0%");

  // Meno categorie pubblicate: le barre che non ci sono restano nascoste. Se la somma pubblicata non
  // arriva al totale, le barre sommano meno di 100 euro e i dettagli dicono la differenza: non si spalma.
  const sparse: PensionsSnapshot = {
    ...example,
    expenditure: [
      {
        year: 2024,
        total: 100,
        oldAge: 60,
        survivors: 27,
        anticipatedOldAge: null,
        disability: 3,
        earlyLabourMarket: null,
        earlyReducedCapacity: null,
        partial: null
      }
    ]
  };
  const sparseWidths = must(pensionsWidths(sparse), "larghezze");
  const sparseClasses = must(pensionsClasses(sparse), "classi");
  const sparseTexts = must(pensionsTexts(IT, "it-IT", sparse), "testi");
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(index => sparseWidths[`pens-mix-${String(index)}-fill`]),
    ["60%", "27%", "3%", "0%", "0%"],
    "60, 27 e 3 euro: i 10 che mancano al totale non vanno a nessuna barra"
  );
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(index => sparseClasses[`pens-mix-${String(index)}`]),
    ["scale-bar is-answer", "scale-bar", "scale-bar", "scale-bar is-missing-row", "scale-bar is-missing-row"]
  );
  assert.match(must(sparseTexts["pens-mix-sum-note"], "la differenza"), /La differenza fra il totale e la somma degli importi pubblicati è /);
  assert.equal(sparseTexts["pens-mix-4-name"], "");
});
