import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withLeads } from "../scripts/build-leads.ts";
import { gdpLimit, symmetricLimit } from "../src/site/answer-bars.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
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
  drawnNames,
  functionGlosses,
  historyFigures,
  columnLabel,
  crossingYear,
  historyGaps,
  lastCommonYear,
  levelFigures,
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
    const key = SPENDING_FUNCTIONS.find(code => code === metric) ?? (metric === "TOTAL" || metric === "GF0107" ? metric : null);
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
  assert.equal(texts["eu-level-it-value"], `${one.format(level.italy.value)}\u00a0€`);
  assert.equal(texts["eu-level-value"], undefined, "la risposta si dice una volta, nella frase: la prima scheda non la ripete");
  assert.equal(texts["eu-level-eu-value"], `${one.format(level.eu.value)}\u00a0€`);
  // La distanza a parole, sui valori a un decimale.
  const gap = Math.round((level.italy.value - level.eu.value) * 10) / 10;
  assert.equal(texts["eu-level-gap-value"], gap === 0 ? "" : `${one.format(Math.abs(gap))}\u00a0€ ${gap > 0 ? "in più" : "in meno"} dell’UE`);
  // Le due barre sulla stessa scala da zero: la barra dell'Italia è il pezzo fino al valore più basso dei
  // due più la distanza, pieno se l'Italia è sopra l'UE e tratteggiato se è sotto.
  // Il binario delle quote del PIL va da 0 a 100 euro, lo stesso di /pensioni e /pressione-fiscale.
  const limit = gdpLimit([level.italy.value, level.eu.value]);
  assert.equal(limit, 100);
  assert.equal(texts["eu-level-scale-high"], `${String(limit)}\u00a0€`);
  assert.equal(texts["eu-level-scale-mid"], String(limit / 2));
  const widths = must(europePageWidths(data), "larghezze");
  const italy = (level.italy.value / limit) * 100;
  const eu = percentOf(widths["eu-level-eu"]);
  assert.ok(Math.abs(eu - (level.eu.value / limit) * 100) <= 0.05);
  assert.ok(Math.abs(percentOf(widths["eu-level-gap-start"]) - Math.min(italy, eu)) <= 0.05);
  assert.ok(Math.abs(percentOf(widths["eu-level-gap"]) - Math.abs(italy - eu)) <= 0.1);
  assert.equal(widths["eu-level-it"], undefined, "la barra dell'Italia è fatta dei due pezzi, senza una larghezza sua");
  const classes = must(europePageClasses(data), "classi");
  assert.equal(classes["eu-level-strip"], "scale-bars is-pair is-joined", "1,6 su 100: il pezzo in più non si stacca");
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
  // Una riga per paese con il suo nome e la sua cifra, nell'ordine della classifica; la barra è lunga
  // quanto il valore sulla scala da zero che finisce al valore più alto (o all'UE, se è più alta); la
  // linea tratteggiata è l'UE sulla stessa scala.
  const names = new Intl.DisplayNames(["it-IT"], { type: "region" });
  const top = must(level.rows[0], "primo");
  const widths = must(europePageWidths(data), "larghezze");
  const longest = Math.max(top.value, level.eu.value);
  level.rows.forEach((row, index) => {
    const at = String(index + 1);
    assert.equal(texts[`eu-rank-name-${at}`], names.of(row.geo === "EL" ? "GR" : row.geo), row.geo);
    assert.match(must(texts[`eu-rank-value-${at}`], "cifra"), /^\d+,\d\u00a0€$/, row.geo);
    assert.equal(widths[`eu-rank-offset-${at}`], "0%", "tutte le barre partono dallo zero");
    assert.ok(Math.abs(percentOf(widths[`eu-rank-bar-${at}`]) - (row.value / longest) * 100) <= 0.05, row.geo);
  });
  assert.equal(texts[`eu-rank-name-${String(level.rows.length + 1)}`], undefined);
  assert.equal(widths["eu-rank-zero"], "0%");
  assert.ok(Math.abs(percentOf(widths["eu-rank-ref"]) - (level.eu.value / longest) * 100) <= 0.05);
  assert.equal(
    texts["eu-rank-eu-label"],
    `UE ${new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(level.eu.value)}\u00a0€`
  );
  // Una sola riga colorata: quella dell'Italia, al suo posto.
  const classes = must(europePageClasses(data), "classi");
  const at = level.rows.findIndex(row => row.geo === ITALY);
  level.rows.forEach((_, index) => {
    assert.equal(classes[`eu-rank-row-${String(index + 1)}`], index === at ? "rank-bar is-answer" : "rank-bar");
  });
  assert.equal(classes[`eu-rank-row-${String(level.rows.length + 1)}`], undefined);
  // Le sigle di qualità non entrano nei disegni: i dati provvisori sono una frase dei dettagli.
  const provisional = level.rows.filter(row => row.flag.includes("p"));
  assert.match(must(texts["eu-countries-flags"], "flag"), provisional.length ? /^Per Eurostat il dato può ancora cambiare \(provvisorio, «p»\): / : /^$/);
  level.rows.forEach((_, index) => {
    assert.doesNotMatch(must(texts[`eu-rank-value-${String(index + 1)}`], "cifra"), /\([a-z]+\)/);
  });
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
  // L'Italia prima: la prima riga della classifica è la sua, in primario.
  const first = fake({ TOTAL: totals(year, { IT: 99 }), ...functionSeries(year, ONES, ONES) });
  const firstTexts = must(europePageTexts(italian, "it-IT", first), "scritte");
  assert.equal(firstTexts["eu-countries-value"], "1º su 27");
  assert.equal(firstTexts["eu-rank-name-1"], "Italia");
  assert.equal(must(europePageClasses(first), "classi")["eu-rank-row-1"], "rank-bar is-answer");
  // Un paese con lo stesso valore dell'Italia: è detto nei dettagli, e non conta come più alto.
  const level = must(levelFigures(complete), "livello");
  const tied = fake({ TOTAL: totals(year, { FR: level.italy.value }), ...functionSeries(year, ONES, ONES) });
  assert.equal(must(europePageTexts(italian, "it-IT", tied), "scritte")["eu-countries-level"], "Alla pari con l’Italia: Francia.");
  assert.equal(must(europePageTexts(italian, "it-IT", complete), "scritte")["eu-countries-level"], "");
  // L'Italia sotto l'UE: la distanza dice «in meno» e il pezzo che manca alla barra è tratteggiato.
  const below = fake({ TOTAL: totals(year, { IT: 20, [EU]: 30 }), ...functionSeries(year, ONES, ONES) });
  assert.equal(must(europePageTexts(italian, "it-IT", below), "scritte")["eu-level-gap-value"], "10,0\u00a0€ in meno dell’UE");
  assert.equal(must(europePageClasses(below), "classi")["eu-level-strip"], "scale-bars is-pair is-below");
});

void test("Domanda 5: da quale anno l’Italia è sopra l’UE-27, contando solo gli anni con tutti e due i dati", async () => {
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
  assert.equal(texts["eu-history-label"], `Italia e UE, dal ${String(history.first)} al ${String(history.last)}`);
  // Le colonne: una per anno dal primo all'ultimo che hanno tutti e due, Italia meno UE a un decimale.
  const gaps = historyGaps(data);
  assert.deepEqual(
    gaps.map(item => item.year),
    both.map(String)
  );
  for (const item of gaps) assert.equal(item.gap, Math.round((at(history.italy, Number(item.year)) - at(history.eu, Number(item.year))) * 10) / 10, item.year);
  assert.deepEqual([gaps[0]?.year, gaps.at(-1)?.year], [String(history.first), String(history.last)]);
  assert.doesNotMatch(Object.values(texts).join(" "), /perché|per colpa|grazie a|covid|pandemi|crisi/i);
  const tables = must(europeTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.history.rows.length, history.years.length, "tutti gli anni");
  const first = tables.history.rows.find(row => row[0] === String(history.years[0]));
  assert.equal(first?.[2], history.italyFirst < history.euFirst ? "n.d." : first?.[2], "un anno senza UE-27 è «n.d.»");
});

void test("Domanda 5: sempre sopra, sopra da un anno, non più sopra; la frase sugli anni di prima", () => {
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
  // L'anno della svolta si segna sotto le colonne solo quando prima c'erano anni sotto o alla pari.
  assert.equal(crossingYear(withHistory(2015, [39, 51, 52], [40, 41, 42])), "2016");
  assert.equal(crossingYear(withHistory(2015, [50, 51, 52], [40, 41, 42])), null, "sempre sopra: nessuna svolta");
  assert.equal(crossingYear(withHistory(2015, [50, 40, 41], [40, 41, 42])), null, "non più sopra: nessuna svolta");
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
  assert.equal(late["eu-history-label"], "Italia e UE, dal 2016 al 2017");
  assert.equal(columnLabel(italian, "it-IT", -1), "−1,0");
  assert.equal(columnLabel(italian, "it-IT", 11), "+11,0");
  assert.equal(late["eu-history-note"], "Nel 2016 era sotto.");
  assert.match(must(late["eu-history-missing"], "dettagli"), /^L’UE-27 ha il dato dal 2016: gli anni prima hanno solo il dato dell’Italia/);
  const figures = must(historyFigures(withHistory(2015, [60, 39, 52], [null, 40, 41])), "storia");
  assert.equal(figures.total, 2);
  assert.deepEqual(figures.eu, [null, 40, 41], "un anno senza dato resta null, non zero");
});

void test("Domanda 3: le dieci voci sull’ultimo anno con tutte le voci, tutte nel disegno, scala simmetrica", async () => {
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
  // Nel disegno i servizi generali (GF01) sono due righe, gli interessi e il resto: la somma non cambia.
  assert.equal(functions.drawn.length, SPENDING_FUNCTIONS.length + 1);
  assert.ok(functions.drawn.every(row => row.code !== "GF01"));
  const sum = (rows: readonly { readonly gap: number }[]): number => Math.round(rows.reduce((all, row) => all + row.gap, 0) * 10) / 10;
  assert.equal(sum(functions.drawn), sum(functions.rows));
  assert.deepEqual(
    functions.drawn.map(row => row.gap),
    [...functions.drawn.map(row => row.gap)].sort((a, b) => b - a)
  );
  const largest = Math.max(...functions.drawn.map(row => Math.abs(row.gap)));
  assert.equal(Math.abs(functions.headline.gap), largest);
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  const names = drawnNames(italian);
  const glosses = functionGlosses(italian);
  const headline = names[functions.headline.code];
  assert.equal(texts["eu-functions-label"], `${headline}, ${String(functions.year)}`);
  assert.match(must(texts["eu-functions-value"], "risposta"), functions.headline.gap > 0 ? /\u00a0€ in più dell’UE$/ : /\u00a0€ in meno dell’UE$/);
  const limit = symmetricLimit(functions.drawn.map(row => row.gap));
  assert.ok(
    functions.drawn.every(row => Math.abs(row.gap) <= limit),
    "nessuna barra tagliata"
  );
  assert.equal(texts["eu-functions-scale-high"], `+${String(limit)}\u00a0€`);
  assert.equal(texts["eu-functions-scale-low"], `−${String(limit)}`);
  const widths = must(europePageWidths(data), "larghezze");
  functions.drawn.forEach((row, index) => {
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
  // Gli interessi (GF0107) stanno dentro i servizi generali (GF01): le due differenze insieme fanno quella della riga.
  const interest = must(functions.interest, "interessi");
  const general = must(
    functions.rows.find(row => row.code === "GF01"),
    "servizi generali"
  );
  assert.equal(Math.round((interest.gap + interest.rest) * 10) / 10, general.gap);
  assert.equal(interest.italy, observationAt(data, "GF0107", ITALY, functions.year).value);
  assert.equal(interest.eu, observationAt(data, "GF0107", EU, functions.year).value);
  // Gli interessi: la differenza a parole, e la spesa totale meno gli interessi rifatta a mano.
  const total = (geo: string): number => must(observationAt(data, "TOTAL", geo, functions.year).value, geo);
  assert.equal(interest.gapWithout, Math.round((total(ITALY) - interest.italy - (total(EU) - interest.eu)) * 10) / 10);
  assert.equal(texts["eu-interest-value"], texts["eu-interest-it-value"]);
  assert.match(must(texts["eu-interest-note"], "senza interessi"), /^Senza interessi, la spesa italiana è .*(come l’UE|dell’UE)\.$/);
  // Sei nomi del disegno hanno sotto che cosa contengono; nei disegni niente «punti» né «% del PIL».
  assert.equal(functions.drawn.filter(row => glosses[row.code] !== "").length, 6);
  const drawn = Object.entries(texts)
    .filter(([key]) => key !== "eu-interest-details" && key !== "eu-functions-split" && !key.endsWith("-missing") && !key.endsWith("-flags"))
    .map(([, value]) => value)
    .join(" ");
  assert.doesNotMatch(drawn, /punti|% del PIL|UE-27/);
  assert.equal(must(europeTables(italian, "it-IT", data), "tabelle").functions.rows.length, 11, "tutte e dieci in tabella, e gli interessi sotto la loro voce");
});

void test("Domanda 3: tutto zero, segni misti e una voce senza dato", () => {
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
  // Un anno nuovo con le dieci voci ma senza interessi: la pagina resta sull'ultimo anno completo.
  const late = fake({
    TOTAL: totals(2024),
    ...Object.fromEntries(SPENDING_FUNCTIONS.map(code => [code, { [ITALY]: { from: 2023, values: [2, 3] }, [EU]: { from: 2023, values: [1, 1] } }])),
    GF0107: { [ITALY]: { from: 2023, values: [1, 1] }, [EU]: { from: 2023, values: [1, null] } }
  });
  assert.equal(must(functionFigures(late), "funzioni").year, 2023);
  // Senza il dato degli interessi nessuna cifra inventata.
  assert.equal(figures.interest, null);
  assert.equal(must(europePageTexts(italian, "it-IT", mixed), "scritte")["eu-interest-value"], undefined);
  assert.equal(figures.headline.code, "GF10");
  assert.equal(figures.headline.gap, -3);
  assert.equal(figures.rows[0]?.code, "GF01");
  assert.equal(figures.rows.at(-1)?.code, "GF10");
  const texts = must(europePageTexts(italian, "it-IT", mixed), "scritte");
  assert.equal(texts["eu-functions-label"], "Protezione sociale, 2024");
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

void test("l'HTML di /europa ha già le scritte dello snapshot (scripts/build-leads.ts) e i cinque disegni", async () => {
  for (const [page, lang] of [
    ["../public/europa.html", "it"],
    ["../public/en/europa.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(withLeads(html, lang), html, `${page}: npm run build:leads`);
    assert.equal((html.match(/data-lead-class="eu-rank-row-\d+"/g) ?? []).length, COUNTRIES.length, "una riga per paese");
    assert.equal((html.match(/data-lead="eu-rank-name-\d+"/g) ?? []).length, COUNTRIES.length, "ogni riga con il nome del paese");
    assert.equal((html.match(/data-lead-width="eu-rank-bar-\d+"/g) ?? []).length, COUNTRIES.length, "ogni riga con la sua barra");
    assert.doesNotMatch(
      html,
      /class="playground-answer"><div><span data-lead="eu-level-label"/,
      "la risposta della prima domanda è detta una volta, nella frase"
    );
    assert.match(
      html,
      /<div class="rank-columns has-years" id="europe-history-chart" role="img" aria-label="[^"]+"><\/div>/,
      "le colonne degli anni le scrive la pagina"
    );
    assert.equal(
      (html.match(/data-lead="eu-function-\d+-name"/g) ?? []).length,
      SPENDING_FUNCTIONS.length + 1,
      "una riga per voce, due per i servizi generali"
    );
    assert.equal((html.match(/ data-reveal/g) ?? []).length, 5, "cinque disegni entrano allo scorrimento");
    assert.doesNotMatch(
      html,
      /class="bar-row|class="card-callout|class="card-caption|class="bar-reference-note/,
      "niente barre, riquadri o didascalie sotto i disegni"
    );
  }
});
