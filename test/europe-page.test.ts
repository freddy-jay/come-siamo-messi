import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withLeads } from "../scripts/build-leads.ts";
import { rankPlace, roundedLimit, symmetricLimit } from "../src/site/answer-bars.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { europeMetricNames } from "../src/site/europe-lead.ts";
import { COUNTRIES } from "../src/site/europe-model.ts";
import {
  EU,
  ITALY,
  SPENDING_FUNCTIONS,
  europePageClasses,
  europePageTexts,
  europePageWidths,
  europeTables,
  functionFigures,
  functionGlosses,
  historyFigures,
  lastCommonYear,
  levelFigures,
  lineSegments,
  observationAt
} from "../src/site/europe-page-model.ts";
import { isEuropeWireSnapshot, type EuropeMetric, type EuropeWireSeries, type EuropeWireSnapshot } from "../src/site/types.ts";

// /europa sul modello A2, su «Il dato parla da sé» (13 dicembre 2026): ogni cifra della pagina esce da
// src/site/europe-page-model.ts su europe.json. Qui i conti si rifanno a mano sullo snapshot, e i casi
// limite (tutto zero, segni misti, valori mancanti, l'Italia a un capo della fila, alla pari, sempre
// sopra o non più sopra l'UE, stessa scala per tutte le righe, nomi lunghi) su snapshot finti.
const italian = translator({});
const english = translator(EN);

async function snapshot(): Promise<EuropeWireSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/europe.json", import.meta.url), "utf8"));
  assert.ok(isEuropeWireSnapshot(parsed), "europe.json nella forma del tipo");
  return parsed;
}

// Uno snapshot finto: per ogni grandezza i paesi dati, ognuno con il suo primo anno e i suoi valori.
type FakeSeries = Readonly<Record<string, EuropeWireSeries>>;
function fake(metrics: Readonly<Partial<Record<EuropeMetric, FakeSeries>>>): EuropeWireSnapshot {
  const series: Partial<Record<EuropeMetric, { PC_GDP: FakeSeries }>> = {};
  for (const [metric, geos] of Object.entries(metrics)) {
    const key = SPENDING_FUNCTIONS.find(code => code === metric) ?? (metric === "TOTAL" ? "TOTAL" : null);
    if (key !== null) series[key] = { PC_GDP: geos };
  }
  return { source: { label: "test", retrievedAt: "2026-10-29T00:00:00Z", datasets: [] }, geographies: {}, series };
}

// La spesa totale di tutti i 27 paesi e dell'UE-27: valori decrescenti per sigla, con le eccezioni date.
function totals(year: number, overrides: Readonly<Record<string, number | null>> = {}): FakeSeries {
  const rows: Record<string, EuropeWireSeries> = {};
  [...COUNTRIES, EU].forEach((geo, index) => {
    const value = geo in overrides ? (overrides[geo] ?? null) : 60 - index;
    rows[geo] = { from: year, values: [value] };
  });
  return rows;
}

// Le dieci voci per l'Italia e l'UE-27 in un anno: null resta null.
function functionSeries(year: number, italy: readonly (number | null)[], eu: readonly number[]): Readonly<Partial<Record<EuropeMetric, FakeSeries>>> {
  return Object.fromEntries(
    SPENDING_FUNCTIONS.map((code, index) => [
      code,
      { [ITALY]: { from: year, values: [italy[index] ?? null] }, [EU]: { from: year, values: [eu[index] ?? null] } }
    ])
  );
}

const ONES = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] as const;

// Una pagina intera finta: i 27 paesi nell'ultimo anno, la storia dell'Italia e dell'UE-27 anno per anno
// fino a quell'anno, le dieci voci alla pari.
function withHistory(from: number, italy: readonly (number | null)[], eu: readonly (number | null)[]): EuropeWireSnapshot {
  const year = from + italy.length - 1;
  return fake({
    TOTAL: { ...totals(year), [ITALY]: { from, values: [...italy] }, [EU]: { from, values: [...eu] } },
    ...functionSeries(year, ONES, ONES)
  });
}

const percentOf = (width: string | undefined): number => Number(must(width, "larghezza").replace("%", ""));

void test("Domanda 1: Italia e UE-27 nello stesso anno, l’ultimo che hanno tutti i 27 paesi, in euro ogni 100 prodotti", async () => {
  const data = await snapshot();
  const level = must(levelFigures(data), "livello");
  assert.equal(level.rows.length, COUNTRIES.length);
  for (const row of level.rows) assert.equal(row.value, observationAt(data, "TOTAL", row.geo, level.year).value);
  assert.equal(level.italy.value, observationAt(data, "TOTAL", ITALY, level.year).value);
  assert.equal(level.eu.value, observationAt(data, "TOTAL", EU, level.year).value);
  // Nessun anno successivo in cui tutti abbiano il dato (oggi il Lussemburgo ha già il 2025, gli altri no).
  assert.equal(lastCommonYear(data, ["TOTAL"], [...COUNTRIES, EU]), level.year);
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const lead = must(texts["eu-lead"], "frase");
  assert.equal(
    lead,
    `Nel ${String(level.year)} in Italia la spesa pubblica era di ${one.format(level.italy.value)}\u00a0euro ogni 100\u00a0euro che il paese produce in un anno (il PIL). Nell’Unione europea (UE) di ${one.format(level.eu.value)}\u00a0euro.`
  );
  assert.doesNotMatch(lead, /%|UE-27|punti/, "nella frase niente «% del PIL», «UE-27» o «punti»");
  assert.equal(texts["eu-level-value"], `${one.format(level.italy.value)}\u00a0€`);
  assert.equal(texts["eu-level-it-value"], texts["eu-level-value"]);
  assert.equal(texts["eu-level-eu-value"], `${one.format(level.eu.value)}\u00a0€`);
  // La distanza a parole, sui valori a un decimale.
  const gap = Math.round((level.italy.value - level.eu.value) * 10) / 10;
  assert.equal(texts["eu-level-gap-value"], gap === 0 ? "" : `${one.format(Math.abs(gap))}\u00a0€ ${gap > 0 ? "in più" : "in meno"} dell’UE`);
  // I due punti sulla stessa scala da zero; il tratto parte dal punto più basso ed è largo la distanza.
  const limit = roundedLimit([level.italy.value, level.eu.value]);
  assert.equal(texts["eu-level-scale-high"], `${String(limit)}\u00a0€`);
  assert.equal(texts["eu-level-scale-mid"], String(limit / 2));
  const widths = must(europePageWidths(data), "larghezze");
  const italy = percentOf(widths["eu-level-it"]);
  const eu = percentOf(widths["eu-level-eu"]);
  assert.ok(Math.abs(italy - (level.italy.value / limit) * 100) <= 0.05);
  assert.ok(Math.abs(eu - (level.eu.value / limit) * 100) <= 0.05);
  assert.equal(percentOf(widths["eu-level-gap-start"]), Math.min(italy, eu));
  assert.ok(Math.abs(percentOf(widths["eu-level-gap"]) - Math.abs(italy - eu)) <= 0.05);
  const classes = must(europePageClasses(data), "classi");
  assert.equal(classes["eu-level-strip"], `dot-strip has-gap-row${level.italy.value < level.eu.value ? " is-below" : ""}`);
});

void test("Domanda 2: i 27 paesi in fila dal rapporto più alto, il posto dell’Italia e i due estremi", async () => {
  const data = await snapshot();
  const level = must(levelFigures(data), "livello");
  for (const [index, row] of level.rows.entries()) {
    const next = level.rows[index + 1];
    if (next) assert.ok(row.value > next.value || (row.value === next.value && row.geo < next.geo), "dal rapporto più alto, a parità per sigla");
  }
  assert.equal(level.higher, level.rows.filter(row => row.value > level.italy.value).length);
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  assert.equal(texts["eu-countries-value"], `${String(level.higher + 1)}º su ${String(level.rows.length)}`);
  assert.match(must(texts["eu-rank-key"], "chiave"), /^27 quadratini, uno per paese: a sinistra dove la spesa pubblica pesa di più/);
  const names = new Intl.DisplayNames(["it-IT"], { type: "region" });
  const top = must(level.rows[0], "primo");
  const bottom = must(level.rows.at(-1), "ultimo");
  assert.equal(texts["eu-rank-top-name"], names.of(top.geo === "EL" ? "GR" : top.geo));
  assert.equal(texts["eu-rank-bottom-name"], names.of(bottom.geo === "EL" ? "GR" : bottom.geo));
  assert.match(must(texts["eu-rank-top-value"], "cifra"), /\u00a0€$/);
  // Un quadratino per paese, uno solo colorato: quello dell'Italia, al suo posto.
  const classes = must(europePageClasses(data), "classi");
  const at = level.rows.findIndex(row => row.geo === ITALY);
  level.rows.forEach((_, index) => {
    assert.equal(classes[`eu-rank-cell-${String(index + 1)}`], index === at ? "rank-cell is-answer" : "rank-cell");
  });
  assert.equal(classes[`eu-rank-cell-${String(level.rows.length + 1)}`], undefined);
  const place = rankPlace(at, level.rows.length);
  assert.equal(classes["eu-rank-pick"], `rank-strip-pick${place.end ? " is-end" : ""}`);
  assert.equal(must(europePageWidths(data), "larghezze")["eu-rank-pick-offset"], `${String(place.offset)}%`);
  // Le sigle di qualità non entrano nei disegni: i dati provvisori sono una frase dei dettagli.
  const provisional = level.rows.filter(row => row.flag.includes("p"));
  assert.match(must(texts["eu-countries-flags"], "flag"), provisional.length ? /^Per Eurostat il dato può ancora cambiare \(provvisorio, «p»\): / : /^$/);
  for (const key of ["eu-rank-top-value", "eu-rank-bottom-value", "eu-rank-italy-value"]) assert.doesNotMatch(must(texts[key], key), /\([a-z]+\)/);
  const tables = must(europeTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.countries.rows.length, level.rows.length + 1, "i 27 paesi e l’UE-27 in tabella");
});

void test("Domande 1 e 2: un paese senza l’ultimo anno riporta tutti all’anno prima; l’Italia a un capo della fila; alla pari; sotto l’UE", () => {
  const year = 2023;
  const complete = fake({ TOTAL: totals(year), ...functionSeries(year, ONES, ONES) });
  assert.equal(must(levelFigures(complete), "livello").year, year);
  // Il Lussemburgo ha anche il 2024: il confronto resta sul 2023 per tutti.
  const ahead = fake({ TOTAL: { ...totals(year), LU: { from: year, values: [40, 41] } } });
  assert.equal(must(levelFigures(ahead), "livello").year, year);
  // Un paese senza il dato: null non diventa zero, il confronto non si fa.
  assert.equal(levelFigures(fake({ TOTAL: totals(year, { MT: null }) })), null);
  // L'Italia prima: il suo nome è già sopra il capo della fila, sotto non si ripete.
  const first = fake({ TOTAL: totals(year, { IT: 99 }), ...functionSeries(year, ONES, ONES) });
  const firstTexts = must(europePageTexts(italian, "it-IT", first), "scritte");
  assert.equal(firstTexts["eu-countries-value"], "1º su 27");
  assert.equal(firstTexts["eu-rank-top-name"], "Italia");
  assert.equal(firstTexts["eu-rank-italy-name"], "");
  assert.equal(firstTexts["eu-rank-italy-value"], "");
  assert.equal(must(europePageClasses(first), "classi")["eu-rank-cell-1"], "rank-cell is-answer");
  // Un paese con lo stesso valore dell'Italia: è detto nei dettagli, e non conta come più alto.
  const level = must(levelFigures(complete), "livello");
  const tied = fake({ TOTAL: totals(year, { FR: level.italy.value }), ...functionSeries(year, ONES, ONES) });
  assert.equal(must(europePageTexts(italian, "it-IT", tied), "scritte")["eu-countries-level"], "Alla pari con l’Italia: Francia.");
  assert.equal(must(europePageTexts(italian, "it-IT", complete), "scritte")["eu-countries-level"], "");
  // L'Italia sotto l'UE: la distanza dice «in meno» e le due etichette si scambiano di posto.
  const below = fake({ TOTAL: totals(year, { IT: 20, [EU]: 30 }), ...functionSeries(year, ONES, ONES) });
  assert.equal(must(europePageTexts(italian, "it-IT", below), "scritte")["eu-level-gap-value"], "10,0\u00a0€ in meno dell’UE");
  assert.equal(must(europePageClasses(below), "classi")["eu-level-strip"], "dot-strip has-gap-row is-below");
});

void test("Domanda 3: da quale anno l’Italia è sopra l’UE-27, contando solo gli anni con tutti e due i dati", async () => {
  const data = await snapshot();
  const history = must(historyFigures(data), "storia");
  const at = (values: readonly (number | null)[], year: number): number => values[history.years.indexOf(year)] ?? 0;
  const both = history.years.filter((_, index) => history.italy[index] != null && history.eu[index] != null);
  assert.equal(history.total, both.length);
  assert.equal(history.below, both.filter(year => at(history.italy, year) < at(history.eu, year)).length);
  // L'UE-27 comincia più tardi dell'Italia: prima i suoi anni sono null, non zero.
  assert.ok(history.eu.slice(0, history.years.indexOf(history.euFirst)).every(value => value === null));
  const since = must(history.aboveSince, "oggi l’Italia è sopra l’UE-27");
  for (const year of both.filter(item => item >= since)) assert.ok(at(history.italy, year) > at(history.eu, year), `${String(year)} sopra`);
  const previous = both.filter(year => year < since).at(-1);
  if (previous !== undefined) assert.ok(!(at(history.italy, previous) > at(history.eu, previous)), "l’anno prima non era sopra");
  assert.deepEqual(
    history.before,
    both.filter(year => year < since)
  );
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  assert.equal(texts["eu-history-value"], since === history.first ? "Sempre sopra l’UE" : `Sopra l’UE dal ${String(since)}`);
  assert.equal(
    texts["eu-history-label"],
    history.italyFirst < history.euFirst
      ? `Italia dal ${String(history.italyFirst)} e UE dal ${String(history.euFirst)}, fino al ${String(history.last)}`
      : `Italia e UE, dal ${String(history.first)} al ${String(history.last)}`
  );
  assert.doesNotMatch(Object.values(texts).join(" "), /perché|per colpa|grazie a|covid|pandemi|crisi/i);
  const tables = must(europeTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.history.rows.length, history.years.length, "tutti gli anni");
  const first = tables.history.rows.find(row => row[0] === String(history.years[0]));
  assert.equal(first?.[2], history.italyFirst < history.euFirst ? "n.d." : first?.[2], "un anno senza UE-27 è «n.d.»");
});

void test("Domanda 3: sempre sopra, sopra da un anno, non più sopra; la frase sugli anni di prima", () => {
  const texts = (italy: readonly (number | null)[], eu: readonly (number | null)[]): Readonly<Record<string, string>> =>
    must(europePageTexts(italian, "it-IT", withHistory(2015, italy, eu)), "scritte");
  // Sempre sopra: nessuna frase sugli anni di prima.
  const always = texts([50, 51, 52], [40, 41, 42]);
  assert.equal(always["eu-history-value"], "Sempre sopra l’UE");
  assert.equal(always["eu-history-note"], "");
  assert.equal(always["eu-history-label"], "Italia e UE, dal 2015 al 2017");
  assert.equal(always["eu-history-missing"], "");
  // Sotto in un anno solo, poi sopra.
  const one = texts([39, 51, 52], [40, 41, 42]);
  assert.equal(one["eu-history-value"], "Sopra l’UE dal 2016");
  assert.equal(one["eu-history-note"], "Nel 2015 era sotto.");
  // Sotto in due e in tre anni di fila.
  assert.equal(texts([39, 40, 52], [40, 41, 42])["eu-history-note"], "Nel 2015 e nel 2016 era sotto.");
  assert.equal(texts([39, 40, 41, 52], [40, 41, 42, 43])["eu-history-note"], "Dal 2015 al 2017 era sempre sotto.");
  // Prima un po' sopra e un po' sotto: il conto, con il contatore concordato; alla pari non è sotto.
  assert.equal(texts([50, 40, 41, 52], [40, 41, 41, 43])["eu-history-note"], "Dal 2015 al 2017 era sotto in 1\u00a0anno su 3.");
  assert.equal(texts([50, 40, 40, 52], [40, 41, 42, 43])["eu-history-note"], "Dal 2015 al 2017 era sotto in 2 anni su 3.");
  assert.equal(texts([40, 52], [40, 43])["eu-history-note"], "", "alla pari non è sotto: nessuna frase");
  // Nell'ultimo anno comune non è sopra: resta il conto degli anni sotto.
  const lost = texts([50, 40, 41], [40, 41, 42]);
  assert.equal(lost["eu-history-label"], "Anni in cui l’Italia era sotto l’UE, dal 2015 al 2017");
  assert.equal(lost["eu-history-value"], "2 su 3");
  // L'UE-27 comincia dopo: gli anni senza il suo dato non entrano nel conto, e i dettagli lo dicono.
  const late = texts([60, 39, 52], [null, 40, 41]);
  assert.equal(late["eu-history-label"], "Italia dal 2015 e UE dal 2016, fino al 2017");
  assert.equal(late["eu-history-note"], "Nel 2016 era sotto.");
  assert.match(must(late["eu-history-missing"], "dettagli"), /^L’UE-27 ha il dato dal 2016: prima c’è solo la linea dell’Italia/);
  const figures = must(historyFigures(withHistory(2015, [60, 39, 52], [null, 40, 41])), "storia");
  assert.equal(figures.total, 2);
  assert.deepEqual(figures.eu, [null, 40, 41], "un anno senza dato resta null, non zero");
});

void test("Domanda 3: la linea si spezza alla discontinuità e nessun punto si perde", () => {
  const years = ["2000", "2001", "2002", "2003"];
  const segments = lineSegments(years, [1, 2, 3, 4], [2002]);
  assert.deepEqual(segments, [
    [1, 2, null, null],
    [null, null, 3, 4]
  ]);
  assert.deepEqual(lineSegments(years, [1, null, 3, 4], []), [[1, null, 3, 4]], "senza discontinuità un tratto solo, con il buco");
});

void test("Domanda 4: le dieci voci sull’ultimo anno con tutte le voci, tutte nel disegno, scala simmetrica", async () => {
  const data = await snapshot();
  const functions = must(functionFigures(data), "funzioni");
  assert.equal(functions.rows.length, SPENDING_FUNCTIONS.length);
  for (const row of functions.rows) {
    const italy = must(observationAt(data, row.code, ITALY, functions.year).value, `${row.code} Italia`);
    const eu = must(observationAt(data, row.code, EU, functions.year).value, `${row.code} UE-27`);
    assert.equal(row.gap, Math.round((italy - eu) * 10) / 10, row.code);
  }
  // Dalla differenza più alta alla più bassa.
  assert.deepEqual(
    functions.rows.map(row => row.gap),
    [...functions.rows.map(row => row.gap)].sort((a, b) => b - a)
  );
  const largest = Math.max(...functions.rows.map(row => Math.abs(row.gap)));
  assert.equal(Math.abs(functions.headline.gap), largest);
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  const names = europeMetricNames(italian);
  const glosses = functionGlosses(italian);
  const headline = names[functions.headline.code];
  assert.equal(texts["eu-functions-label"], `La differenza più grande, ${String(functions.year)}: ${headline.charAt(0).toLowerCase()}${headline.slice(1)}`);
  assert.match(must(texts["eu-functions-value"], "risposta"), functions.headline.gap > 0 ? /\u00a0€ in più dell’UE$/ : /\u00a0€ in meno dell’UE$/);
  const limit = symmetricLimit(functions.rows.map(row => row.gap));
  assert.ok(
    functions.rows.every(row => Math.abs(row.gap) <= limit),
    "nessuna barra tagliata"
  );
  assert.equal(texts["eu-functions-scale-high"], `+${String(limit)}\u00a0€`);
  assert.equal(texts["eu-functions-scale-low"], `−${String(limit)}`);
  const widths = must(europePageWidths(data), "larghezze");
  functions.rows.forEach((row, index) => {
    const key = `eu-function-${String(index + 1)}`;
    const negative = percentOf(widths[`${key}-negative`]);
    const positive = percentOf(widths[`${key}-positive`]);
    assert.equal(row.gap < 0 ? positive : negative, 0, "una mezza barra sola, dal lato del segno");
    assert.ok(Math.abs(Math.max(negative, positive) - (Math.abs(row.gap) / limit) * 100) <= 0.05);
    // I nomi lunghi restano interi («Cultura, ricreazione e religione»): nessun taglio con i puntini.
    assert.equal(texts[`${key}-name`], names[row.code]);
    assert.equal(texts[`${key}-gloss`], glosses[row.code]);
    // Fino a 0,1 la riga non porta la cifra: la differenza sta dentro l'arrotondamento dei due valori.
    assert.match(
      must(texts[`${key}-value`], "cifra"),
      row.gap === 0 ? /^come l’UE$/ : Math.abs(row.gap) <= 0.1 ? /^quasi come l’UE$/ : row.gap > 0 ? /^\+\d+,\d\u00a0€$/ : /^−\d+,\d\u00a0€$/
    );
  });
  // Sei nomi hanno sotto che cosa contengono; nei disegni niente «punti» né «% del PIL».
  assert.equal(Object.values(glosses).filter(Boolean).length, 6);
  const drawn = Object.entries(texts)
    .filter(([key]) => !key.endsWith("-missing") && !key.endsWith("-flags"))
    .map(([, value]) => value)
    .join(" ");
  assert.doesNotMatch(drawn, /punti|% del PIL|UE-27/);
  assert.equal(must(europeTables(italian, "it-IT", data), "tabelle").functions.rows.length, 10, "tutte e dieci in tabella");
});

void test("Domanda 4: tutto zero, segni misti e una voce senza dato", () => {
  const flat = (italy: readonly (number | null)[], eu: readonly number[]): EuropeWireSnapshot =>
    fake({ TOTAL: totals(2024), ...functionSeries(2024, italy, eu) });
  // Tutto zero: nessuna barra, scala minima ±1, ogni riga «come l’UE».
  const zero = flat(ONES, ONES);
  const zeroWidths = must(europePageWidths(zero), "larghezze");
  assert.ok(Object.entries(zeroWidths).every(([key, width]) => !key.startsWith("eu-function-") || width === "0%"));
  const zeroTexts = must(europePageTexts(italian, "it-IT", zero), "scritte");
  assert.equal(zeroTexts["eu-functions-value"], "Come l’UE in ogni voce");
  assert.equal(zeroTexts["eu-function-1-value"], "come l’UE");
  assert.equal(zeroTexts["eu-functions-scale-high"], "+1\u00a0€");
  // Segni misti: la risposta è la voce più lontana, anche quando è sotto l'UE-27.
  const mixed = flat([5, 1, 1, 1, 1, 1, 1, 1, 1, 1], [4, 1, 1, 1, 1, 1, 1, 1, 1, 4]);
  const figures = must(functionFigures(mixed), "funzioni");
  assert.equal(figures.headline.code, "GF10");
  assert.equal(figures.headline.gap, -3);
  assert.equal(figures.rows[0]?.code, "GF01");
  assert.equal(figures.rows.at(-1)?.code, "GF10");
  const texts = must(europePageTexts(italian, "it-IT", mixed), "scritte");
  assert.equal(texts["eu-functions-label"], "La differenza più grande, 2024: protezione sociale");
  assert.equal(texts["eu-functions-value"], "3,0\u00a0€ in meno dell’UE");
  assert.equal(texts["eu-function-1-value"], "+1,0\u00a0€");
  assert.equal(texts["eu-function-10-value"], "−3,0\u00a0€");
  // Una differenza di 0,1, da una parte o dall'altra: «quasi come l’UE», senza cifra; a 0,2 la cifra c'è.
  const near = must(europePageTexts(italian, "it-IT", flat([1.1, 0.9, 1.2, 1, 1, 1, 1, 1, 1, 1], ONES)), "scritte");
  assert.deepEqual(
    [near["eu-function-1-value"], near["eu-function-2-value"], near["eu-function-3-value"], near["eu-function-10-value"]],
    ["+0,2\u00a0€", "quasi come l’UE", "come l’UE", "quasi come l’UE"]
  );
  // Una voce senza dato per l'Italia: l'anno non è comune, nessun confronto inventato.
  assert.equal(functionFigures(flat([5, 1, 1, 1, null, 1, 1, 1, 1, 1], [4, 1, 1, 1, 1, 1, 1, 1, 1, 4])), null);
});

void test("in inglese le stesse cifre, con le parole tradotte", async () => {
  const data = await snapshot();
  const texts = must(europePageTexts(english, "en-GB", data), "scritte");
  const level = must(levelFigures(data), "livello");
  assert.match(
    must(texts["eu-lead"], "frase"),
    new RegExp(`^In ${String(level.year)} public spending in Italy was \\d+\\.\\d\u00a0euros for every 100\u00a0euros`)
  );
  assert.match(must(texts["eu-functions-value"], "cifra"), /(more|less) than the EU$/);
  assert.match(must(texts["eu-countries-value"], "posto"), /of 27$/);
});

void test("l'HTML di /europa ha già le scritte dello snapshot (scripts/build-leads.ts) e i quattro disegni", async () => {
  for (const [page, lang] of [
    ["../public/europa.html", "it"],
    ["../public/en/europa.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(withLeads(html, lang), html, `${page}: npm run build:leads`);
    assert.equal((html.match(/data-lead-class="eu-rank-cell-\d+"/g) ?? []).length, COUNTRIES.length, "un quadratino per paese");
    assert.equal((html.match(/data-lead="eu-function-\d+-name"/g) ?? []).length, SPENDING_FUNCTIONS.length, "una riga per voce");
    assert.equal((html.match(/ data-reveal/g) ?? []).length, 3, "tre disegni entrano allo scorrimento");
    assert.doesNotMatch(
      html,
      /class="bar-row|class="card-callout|class="card-caption|class="bar-reference-note/,
      "niente barre, riquadri o didascalie sotto i disegni"
    );
  }
});
