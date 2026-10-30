import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withLeads } from "../scripts/build-leads.ts";
import { roundedLimit, symmetricLimit } from "../src/site/answer-bars.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { europeMetricNames } from "../src/site/europe-lead.ts";
import { COUNTRIES } from "../src/site/europe-model.ts";
import {
  EU,
  ITALY,
  SHOWN_COUNTRIES,
  SHOWN_FUNCTIONS,
  SPENDING_FUNCTIONS,
  europePageClasses,
  europePageTexts,
  europePageWidths,
  europeTables,
  functionFigures,
  historyFigures,
  lastCommonYear,
  levelFigures,
  lineSegments,
  observationAt,
  shownCountries
} from "../src/site/europe-page-model.ts";
import { isEuropeWireSnapshot, type EuropeMetric, type EuropeWireSeries, type EuropeWireSnapshot } from "../src/site/types.ts";

// /europa sul modello A2 (consegna in docs/design/developer-handoff, «Europa»): ogni cifra della pagina
// esce da src/site/europe-page-model.ts su europe.json. Qui i conti si rifanno a mano sullo snapshot, e
// i casi limite della consegna («Confronti»: tutto zero, segni misti, valori mancanti, riferimento dentro
// la scala, stessa scala per tutte le righe, nomi lunghi) su snapshot finti.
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

void test("Domanda 1: i 27 paesi e l’UE-27 nello stesso anno, l’ultimo che hanno tutti", async () => {
  const data = await snapshot();
  const level = must(levelFigures(data), "livello");
  assert.equal(level.rows.length, COUNTRIES.length);
  for (const row of level.rows) assert.equal(row.value, observationAt(data, "TOTAL", row.geo, level.year).value);
  assert.equal(level.eu.value, observationAt(data, "TOTAL", EU, level.year).value);
  // Nessun anno successivo in cui tutti abbiano il dato (oggi il Lussemburgo ha già il 2025, gli altri no).
  assert.equal(lastCommonYear(data, ["TOTAL"], [...COUNTRIES, EU]), level.year);
  for (const [index, row] of level.rows.entries()) {
    const next = level.rows[index + 1];
    if (next) assert.ok(row.value > next.value || (row.value === next.value && row.geo < next.geo), "dalla quota più alta, a parità per sigla");
  }
  assert.equal(level.higher, level.rows.filter(row => row.value > level.italy.value).length);
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  assert.match(must(texts["eu-lead"], "frase"), new RegExp(`^Nel ${String(level.year)} la spesa delle amministrazioni pubbliche era`));
  assert.match(must(texts["eu-lead"], "frase"), /prodotto interno lordo \(PIL\)/);
  assert.match(must(texts["eu-level-note"], "nota"), /punti percentuali (sopra|sotto)/);
  // La scala da zero contiene tutti i paesi e l'UE-27.
  const limit = roundedLimit([level.eu.value, ...level.rows.map(row => row.value)]);
  assert.ok(level.rows.every(row => row.value <= limit) && level.eu.value <= limit);
  assert.equal(texts["eu-level-scale-high"], `${String(limit)}% del PIL`);
});

void test("Domanda 1: la selezione del grafico, dichiarata, con l’UE-27 al suo posto", async () => {
  const data = await snapshot();
  const level = must(levelFigures(data), "livello");
  const shown = shownCountries(level);
  assert.equal(shown.rows.length, SHOWN_COUNTRIES + 1, "sette paesi e l’UE-27");
  const geos = shown.rows.map(row => row.geo);
  for (const geo of [ITALY, EU, "FR", "DE", "ES", must(level.rows[0], "primo").geo, must(level.rows.at(-1), "ultimo").geo]) assert.ok(geos.includes(geo), geo);
  // In ordine di quota, l’UE-27 compresa.
  assert.deepEqual(
    shown.rows.map(row => row.value),
    [...shown.rows.map(row => row.value)].sort((a, b) => b - a)
  );
  // Il vicino dell'Italia in classifica, prima quello sopra.
  const at = level.rows.findIndex(row => row.geo === ITALY);
  assert.equal(shown.neighbours[0], level.rows[at - 1]?.geo);
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  assert.match(must(texts["eu-level-title"], "titolo"), /7 paesi su 27 e l’UE-27$/);
  assert.match(must(texts["eu-level-selection"], "selezione"), /Tutti i 27 paesi sono nella tabella/);
  // Una classe per riga: l'Italia in primario, l'UE-27 a righe, gli altri in grigio.
  const classes = must(europePageClasses(data), "classi");
  shown.rows.forEach((row, index) => {
    const name = must(classes[`eu-level-${String(index + 1)}`], "classe");
    assert.match(name, row.geo === ITALY ? /is-answer/ : row.geo === EU ? /is-aggregate/ : /is-context/);
  });
  // Le barre sulla stessa scala: la più lunga è la quota più alta, la stessa proporzione per tutte.
  const widths = must(europePageWidths(data), "larghezze");
  const limit = roundedLimit([level.eu.value, ...level.rows.map(row => row.value)]);
  shown.rows.forEach((row, index) => {
    const width = Number(must(widths[`eu-level-${String(index + 1)}`], "larghezza").replace("%", ""));
    assert.ok(Math.abs(width - (row.value / limit) * 100) <= 0.05, `${row.geo}: ${String(width)}%`);
  });
  // Le cifre non mostrano codici; la didascalia spiega i dati provvisori.
  const provisional = shown.rows.filter(row => row.flag.includes("p"));
  provisional.forEach(row => {
    const index = shown.rows.indexOf(row) + 1;
    assert.doesNotMatch(must(texts[`eu-level-${String(index)}-value`], "cifra"), /\([a-z]+\)/);
  });
  assert.match(must(texts["eu-level-flags"], "flag"), provisional.length ? /^Dato provvisorio secondo Eurostat/ : /^Nessuno dei dati/);
});

void test("Domanda 1: un paese senza l’ultimo anno riporta tutti all’anno prima; con un paese mancante sempre, nessun confronto", () => {
  const year = 2023;
  const complete = fake({ TOTAL: totals(year) });
  assert.equal(must(levelFigures(complete), "livello").year, year);
  // Il Lussemburgo ha anche il 2024: il confronto resta sul 2023 per tutti.
  const ahead = fake({ TOTAL: { ...totals(year), LU: { from: year, values: [40, 41] } } });
  assert.equal(must(levelFigures(ahead), "livello").year, year);
  // Un paese senza il dato: null non diventa zero, il confronto non si fa.
  assert.equal(levelFigures(fake({ TOTAL: totals(year, { MT: null }) })), null);
  // L'Italia prima in classifica: la selezione resta di sette paesi.
  const first = fake({ TOTAL: totals(year, { IT: 99 }) });
  const shown = shownCountries(must(levelFigures(first), "livello"));
  assert.equal(shown.rows.length, SHOWN_COUNTRIES + 1);
  assert.equal(shown.highest, ITALY);
});

void test("Domanda 2: anni sopra l’UE-27 contati solo dove ci sono tutti e due i dati; i buchi restano buchi", async () => {
  const data = await snapshot();
  const history = must(historyFigures(data), "storia");
  const both = history.years.filter((_, index) => history.italy[index] != null && history.eu[index] != null);
  assert.equal(history.total, both.length);
  assert.equal(history.above, both.filter(year => (history.italy[history.years.indexOf(year)] ?? 0) > (history.eu[history.years.indexOf(year)] ?? 0)).length);
  // L'UE-27 comincia più tardi dell'Italia: prima i suoi anni sono null, non zero.
  const euFirst = history.years.indexOf(history.euFirst);
  assert.ok(history.eu.slice(0, euFirst).every(value => value === null));
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  assert.equal(texts["eu-history-value"], `${String(history.above)} su ${String(history.total)}`);
  assert.doesNotMatch(Object.values(texts).join(" "), /perché|per colpa|grazie a|covid|pandemi|crisi/i);
  const tables = must(europeTables(italian, "it-IT", data), "tabelle");
  assert.equal(tables.history.rows.length, history.years.length, "tutti gli anni");
  const before = tables.history.rows.find(row => row[0] === String(history.years[0]));
  assert.equal(before?.[2], "n.d.", "un anno senza UE-27 è «n.d.»");
});

void test("Domanda 2: la linea si spezza alla discontinuità e nessun punto si perde", () => {
  const years = ["2000", "2001", "2002", "2003"];
  const segments = lineSegments(years, [1, 2, 3, 4], [2002]);
  assert.deepEqual(segments, [
    [1, 2, null, null],
    [null, null, 3, 4]
  ]);
  assert.deepEqual(lineSegments(years, [1, null, 3, 4], []), [[1, null, 3, 4]], "senza discontinuità un tratto solo, con il buco");
});

void test("Domanda 3: le dieci voci sull’ultimo anno con tutte le voci, otto nel grafico, scala simmetrica", async () => {
  const data = await snapshot();
  const functions = must(functionFigures(data), "funzioni");
  assert.equal(functions.rows.length, SPENDING_FUNCTIONS.length);
  assert.equal(functions.shown.length, SHOWN_FUNCTIONS);
  for (const row of functions.rows) {
    const italy = must(observationAt(data, row.code, ITALY, functions.year).value, `${row.code} Italia`);
    const eu = must(observationAt(data, row.code, EU, functions.year).value, `${row.code} UE-27`);
    assert.equal(row.gap, Math.round((italy - eu) * 10) / 10, row.code);
  }
  // Le otto del grafico sono le differenze più grandi in valore assoluto.
  const smallest = Math.min(...functions.shown.map(row => Math.abs(row.gap)));
  const left = functions.rows.filter(row => !functions.shown.includes(row));
  assert.ok(left.every(row => Math.abs(row.gap) <= smallest));
  const largest = Math.max(...functions.rows.map(row => Math.abs(row.gap)));
  assert.equal(Math.abs(functions.headline.gap), largest);
  const texts = must(europePageTexts(italian, "it-IT", data), "scritte");
  const limit = symmetricLimit(functions.shown.map(row => row.gap));
  assert.ok(
    functions.shown.every(row => Math.abs(row.gap) <= limit),
    "nessuna barra tagliata"
  );
  assert.equal(texts["eu-functions-scale-high"], `+${String(limit)}`);
  assert.match(must(texts["eu-functions-note"], "nota"), /non nella qualità dei servizi/);
  const widths = must(europePageWidths(data), "larghezze");
  functions.shown.forEach((row, index) => {
    const negative = Number(must(widths[`eu-function-${String(index + 1)}-negative`], "sinistra").replace("%", ""));
    const positive = Number(must(widths[`eu-function-${String(index + 1)}-positive`], "destra").replace("%", ""));
    assert.equal(row.gap < 0 ? positive : negative, 0, "una mezza barra sola, dal lato del segno");
    assert.ok(Math.abs(Math.max(negative, positive) - (Math.abs(row.gap) / limit) * 100) <= 0.05);
  });
  assert.equal(must(europeTables(italian, "it-IT", data), "tabelle").functions.rows.length, 10, "tutte e dieci in tabella");
  // I nomi lunghi restano interi («Cultura, ricreazione e religione»): nessun taglio con i puntini.
  const names = europeMetricNames(italian);
  functions.shown.forEach((row, index) => {
    assert.equal(texts[`eu-function-${String(index + 1)}-name`], names[row.code]);
  });
});

void test("Domanda 3: tutto zero, segni misti e nomi lunghi", () => {
  // Le dieci voci per l'Italia e l'UE-27 nel 2024, con la spesa totale dei 27 paesi (serve alla pagina
  // intera); null resta null.
  const flat = (italy: readonly (number | null)[], eu: readonly number[]): EuropeWireSnapshot =>
    fake({
      TOTAL: totals(2024),
      ...Object.fromEntries(
        SPENDING_FUNCTIONS.map((code, index) => [
          code,
          { [ITALY]: { from: 2024, values: [italy[index] ?? null] }, [EU]: { from: 2024, values: [eu[index] ?? null] } }
        ])
      )
    });
  // Tutto zero: nessuna barra, scala minima ±1, cifre «±0,0 punti».
  const zero = flat([1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  const zeroWidths = must(europePageWidths(zero), "larghezze");
  assert.ok(Object.entries(zeroWidths).every(([key, width]) => !key.startsWith("eu-function-") || width === "0%"));
  const zeroTexts = must(europePageTexts(italian, "it-IT", zero), "scritte");
  assert.equal(zeroTexts["eu-functions-value"], "±0,0 punti");
  assert.equal(zeroTexts["eu-functions-scale-high"], "+1");
  // Segni misti: la voce più lontana sotto l'UE-27 apre la risposta, e la nota nomina l'altro lato.
  const mixed = flat([5, 1, 1, 1, 1, 1, 1, 1, 1, 1], [4, 1, 1, 1, 1, 1, 1, 1, 1, 4]);
  const figures = must(functionFigures(mixed), "funzioni");
  assert.equal(figures.headline.code, "GF10");
  assert.equal(figures.headline.gap, -3);
  const texts = must(europePageTexts(italian, "it-IT", mixed), "scritte");
  assert.match(must(texts["eu-functions-note"], "nota"), /Sopra l’UE-27 soprattutto servizi pubblici generali, 1,0\u00a0punti in più\./);
  // Una voce senza dato per l'Italia: l'anno non è comune, nessun confronto inventato.
  assert.equal(functionFigures(flat([5, 1, 1, 1, null, 1, 1, 1, 1, 1], [4, 1, 1, 1, 1, 1, 1, 1, 1, 4])), null);
});

void test("in inglese le stesse cifre, con le parole tradotte", async () => {
  const data = await snapshot();
  const texts = must(europePageTexts(english, "en-GB", data), "scritte");
  const level = must(levelFigures(data), "livello");
  assert.match(must(texts["eu-lead"], "frase"), new RegExp(`^In ${String(level.year)}, general government spending was`));
  assert.match(must(texts["eu-functions-value"], "cifra"), /points$/);
});

void test("l'HTML di /europa ha già le scritte dello snapshot (scripts/build-leads.ts)", async () => {
  for (const [page, lang] of [
    ["../public/europa.html", "it"],
    ["../public/en/europa.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(withLeads(html, lang), html, `${page}: npm run build:leads`);
    assert.equal((html.match(/data-lead-class="eu-level-\d"/g) ?? []).length, SHOWN_COUNTRIES + 1);
    assert.equal((html.match(/data-lead="eu-function-\d-name"/g) ?? []).length, SHOWN_FUNCTIONS);
  }
});
