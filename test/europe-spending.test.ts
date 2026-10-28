import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SPENDING_FUNCTIONS,
  largestSpendingGap,
  spendingCaption,
  spendingCardFigure,
  spendingComparison,
  spendingLead,
  spendingYear
} from "../src/site/europe-spending-model.ts";
import { COUNTRIES, historyExtremes, observation } from "../src/site/europe-model.ts";
import { decodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { must } from "../src/site/errors.ts";
import { isEuropeWireSnapshot, type EuropeSnapshot, type EuropeWireSnapshot } from "../src/site/types.ts";

// La scheda «In quali voci l’Italia spende più e meno dell’UE-27?» di /europa e le linee di contesto della serie
// storica. Ogni cifra si ricalcola qui dai valori grezzi di public/data/europe.json, per strade
// diverse da quelle del modello: se il modello sbaglia, il conto a mano non lo segue.

const it = translator({});
const en = translator(EN);
const NBSP = " ";

function wire(): EuropeWireSnapshot {
  const payload: unknown = JSON.parse(readFileSync(new URL("../public/data/europe.json", import.meta.url), "utf8"));
  assert.ok(isEuropeWireSnapshot(payload), "europe.json fuori forma");
  return payload;
}

// Il valore grezzo di una cella del file compatto: il primo anno della serie più la posizione.
function raw(data: EuropeWireSnapshot, metric: string, geo: string, year: number): number | null {
  const series = Object.entries(data.series).find(([name]) => name === metric)?.[1]?.PC_GDP?.[geo];
  if (!series) return null;
  return series.values[year - series.from] ?? null;
}

// Uno snapshot fatto a mano: per ogni funzione e paese il valore dell'anno, o niente.
function synthetic(values: Readonly<Record<string, Readonly<Record<string, Readonly<Record<number, number>>>>>>): EuropeSnapshot {
  const series: Record<string, { PC_GDP: Record<string, Record<string, { value: number; flag: string }>> }> = {};
  for (const [fn, geos] of Object.entries(values)) {
    const byGeo: Record<string, Record<string, { value: number; flag: string }>> = {};
    for (const [geo, years] of Object.entries(geos)) byGeo[geo] = Object.fromEntries(Object.entries(years).map(([year, value]) => [year, { value, flag: "" }]));
    series[fn] = { PC_GDP: byGeo };
  }
  return { source: { label: "", retrievedAt: "", datasets: [] }, geographies: {}, series };
}

// Tutte e dieci le funzioni per Italia e UE-27, con gli stessi valori, in un anno.
function complete(year: number, italy: number, aggregate: number): Record<string, Record<string, Record<number, number>>> {
  return Object.fromEntries(SPENDING_FUNCTIONS.map(fn => [fn, { IT: { [year]: italy }, EU27_2020: { [year]: aggregate } }]));
}

void test("l'anno della scheda è l'ultimo con tutte e dieci le voci per l'Italia e l’UE-27", () => {
  const values = complete(2023, 2, 1);
  // Nel 2024 l’UE-27 non ha ancora la difesa: il 2024 non vale, anche se l'Italia ce l'ha tutto.
  for (const fn of SPENDING_FUNCTIONS) {
    must(values[fn], fn)["IT"] = { 2023: 2, 2024: 3 };
    if (fn !== "GF02") must(values[fn], fn)["EU27_2020"] = { 2023: 1, 2024: 1 };
  }
  assert.equal(spendingYear(synthetic(values)), 2023);
  assert.equal(spendingYear(synthetic({})), null);
});

void test("un paese senza dato nell'anno resta fuori dalla riga e finisce fra i mancanti, mai come zero", () => {
  const values = complete(2024, 2, 1);
  must(values["GF07"], "GF07")["FR"] = { 2024: 9.5 };
  // La Germania ha solo il 2023: nel 2024 manca, non vale il suo anno prima.
  must(values["GF07"], "GF07")["DE"] = { 2023: 9.9 };
  const comparison = must(spendingComparison(synthetic(values)), "confronto");
  const health = must(
    comparison.rows.find(row => row.fn === "GF07"),
    "riga della sanità"
  );
  assert.deepEqual(
    health.others.map(dot => dot.geo),
    ["FR"]
  );
  assert.ok(health.missing.includes("DE"));
  assert.equal(health.missing.length, COUNTRIES.length - 2);
});

void test("lo scarto si arrotonda una volta sulle cifre mostrate: 21,3 − 19,6 fa 1,7", () => {
  const values = complete(2024, 1, 1);
  values["GF10"] = { IT: { 2024: 21.3 }, EU27_2020: { 2024: 19.6 } };
  const comparison = must(spendingComparison(synthetic(values)), "confronto");
  assert.equal(must(comparison.rows[0], "prima riga").gap, 1.7);
  assert.equal(must(comparison.rows[0], "prima riga").fn, "GF10");
});

void test("a pari scarto la risposta nomina tutte le voci, e fra +x e −x vince quella sopra l’UE-27", () => {
  const values = complete(2024, 1, 1);
  values["GF07"] = { IT: { 2024: 6.6 }, EU27_2020: { 2024: 7.4 } };
  values["GF09"] = { IT: { 2024: 4.0 }, EU27_2020: { 2024: 4.8 } };
  const tie = must(spendingComparison(synthetic(values)), "confronto");
  assert.deepEqual(
    largestSpendingGap(tie).map(row => row.fn),
    ["GF07", "GF09"]
  );
  assert.equal(must(spendingCardFigure(it, "it-IT", tie), "risposta").value, `Sanità e istruzione: −0,8${NBSP}punti`);
  assert.match(must(spendingCardFigure(it, "it-IT", tie), "risposta").label, /^2024, la voce più sotto l’UE-27/);
  values["GF01"] = { IT: { 2024: 2.8 }, EU27_2020: { 2024: 2.0 } };
  const mixed = must(spendingComparison(synthetic(values)), "confronto");
  assert.deepEqual(
    largestSpendingGap(mixed).map(row => row.fn),
    ["GF01"]
  );
});

void test("sui dati veri: anno, ordine, scarti e risposta ricalcolati dai valori grezzi di europe.json", () => {
  const data = wire();
  const comparison = must(spendingComparison(decodeEuropeSnapshot(data)), "confronto");
  // L'anno: l'ultimo in cui Italia e UE-27 hanno tutte e dieci le funzioni, cercato a ritroso.
  let expectedYear = 0;
  for (let year = 2030; year >= 2000 && !expectedYear; year--)
    if (SPENDING_FUNCTIONS.every(fn => raw(data, fn, "IT", year) !== null && raw(data, fn, "EU27_2020", year) !== null)) expectedYear = year;
  assert.equal(comparison.year, expectedYear);
  // Scarti in decimi interi (niente virgola mobile) e ordine dal più alto.
  const tenths = SPENDING_FUNCTIONS.map(fn => ({
    fn,
    gap: Math.round(must(raw(data, fn, "IT", expectedYear), fn) * 10) - Math.round(must(raw(data, fn, "EU27_2020", expectedYear), fn) * 10)
  })).sort((a, b) => b.gap - a.gap || a.fn.localeCompare(b.fn));
  assert.deepEqual(
    comparison.rows.map(row => row.fn),
    tenths.map(row => row.fn)
  );
  assert.deepEqual(
    comparison.rows.map(row => Math.round(row.gap * 10)),
    tenths.map(row => row.gap)
  );
  // Ogni riga porta tutti gli altri 26 Stati con un dato, o li elenca fra i mancanti.
  for (const row of comparison.rows) assert.equal(row.others.length + row.missing.length, COUNTRIES.length - 1);
  // La risposta: la voce con lo scarto più grande in valore assoluto, scritta con il segno.
  const widest = Math.max(...tenths.map(row => Math.abs(row.gap)));
  const top = must(
    tenths.find(row => Math.abs(row.gap) === widest),
    "voce più lontana"
  );
  const figure = must(spendingCardFigure(it, "it-IT", comparison), "risposta");
  const sign = top.gap > 0 ? "+" : top.gap < 0 ? "−" : "";
  const digits = `${Math.trunc(Math.abs(top.gap) / 10)},${Math.abs(top.gap) % 10}`;
  assert.ok(figure.value.endsWith(`: ${sign}${digits}${NBSP}punti`), figure.value);
  assert.ok(figure.label.startsWith(`${expectedYear}, `));
  assert.match(figure.label, /calcolo del portale/);
  assert.match(spendingCaption(it, comparison), new RegExp(`nel ${expectedYear}.*calcolo del portale`));
  // Con i dati del 22 ottobre 2026: protezione sociale, 21,3% contro 19,5% nel 2024 (il 5 settembre
  // l’UE-27 era al 19,6%, poi Eurostat ha rivisto la serie).
  if (expectedYear === 2024 && top.fn === "GF10") assert.equal(figure.value, `Protezione sociale: +1,8${NBSP}punti`);
  // In inglese la stessa cifra, con il punto decimale.
  assert.ok(must(spendingCardFigure(en, "en-GB", comparison), "risposta inglese").value.endsWith(`${sign}${digits.replace(",", ".")}${NBSP}points`));
});

void test("le linee di contesto nominano il più alto e il più basso nell'ultimo anno, chi non ha il dato non concorre", () => {
  const snap = synthetic({ debt: {} });
  const series = {
    debt: {
      PC_GDP: {
        EL: { "2025": { value: 150, flag: "" } },
        EE: { "2025": { value: 24, flag: "" } },
        FR: { "2025": { value: 115, flag: "" } },
        LU: { "2024": { value: 1, flag: "" } }
      }
    }
  };
  const data: EuropeSnapshot = { ...snap, series };
  assert.deepEqual(historyExtremes(data, "debt", "gdp", ["EL", "EE", "FR", "LU"], 2025), { highest: "EL", lowest: "EE" });
  assert.equal(historyExtremes(data, "debt", "gdp", ["LU"], 2025), null);
  // Sui dati veri: il conto a mano sui valori grezzi del debito, fra tutti gli Stati tranne l'Italia.
  const real = wire();
  const decoded = decodeEuropeSnapshot(real);
  const year = 2025;
  const others = COUNTRIES.filter(geo => geo !== "IT");
  const valued = others.flatMap(geo => {
    const value = raw(real, "debt", geo, year);
    return value === null ? [] : [{ geo, value }];
  });
  if (valued.length) {
    const max = Math.max(...valued.map(row => row.value));
    const min = Math.min(...valued.map(row => row.value));
    const found = must(historyExtremes(decoded, "debt", "gdp", others, year), "estremi");
    assert.equal(observation(decoded, "debt", "gdp", found.highest, year).value, max);
    assert.equal(observation(decoded, "debt", "gdp", found.lowest, year).value, min);
  }
});

// La frase d'apertura di /europa è la risposta della prima scheda (D9): la voce più sopra l’UE-27 e
// quella più sotto, con gli scarti, e «calcolo del portale» accanto.
void test("la frase d'apertura dice dove l'Italia spende di più e di meno dell’UE-27, ricalcolata dai valori grezzi", () => {
  const data = wire();
  const comparison = must(spendingComparison(decodeEuropeSnapshot(data)), "confronto");
  const lead = must(spendingLead(it, "it-IT", comparison), "frase d'apertura");
  const gaps = SPENDING_FUNCTIONS.map(fn => ({
    fn,
    gap: Math.round(must(raw(data, fn, "IT", comparison.year), fn) * 10) - Math.round(must(raw(data, fn, "EU27_2020", comparison.year), fn) * 10)
  }));
  const top = Math.max(...gaps.map(row => row.gap));
  const bottom = Math.min(...gaps.map(row => row.gap));
  const tenths = (value: number): string => `${Math.trunc(Math.abs(value) / 10)},${Math.abs(value) % 10}`;
  assert.ok(lead.answer.startsWith(`Nel ${comparison.year} l’Italia spende `), lead.answer);
  if (top > 0) assert.ok(lead.answer.includes(`, +${tenths(top)}${NBSP}punti percentuali di PIL`), lead.answer);
  // PIL sciolto la prima volta, nella frase d'apertura.
  assert.ok(lead.answer.includes(`PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce)`), lead.answer);
  if (bottom < 0) assert.ok(lead.answer.includes(`, −${tenths(bottom)}${NBSP}punti`), lead.answer);
  assert.match(lead.context, /calcolo del portale/);
  // Con i dati del 5 settembre 2026.
  if (comparison.year === 2024 && top === 17 && bottom === -8)
    assert.equal(
      lead.answer,
      `Nel 2024 l’Italia spende più dell’UE-27 soprattutto in protezione sociale, +1,7${NBSP}punti percentuali di PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce), e meno soprattutto in sanità e istruzione, −0,8${NBSP}punti ciascuna.`
    );
  assert.ok(must(spendingLead(en, "en-GB", comparison), "frase inglese").answer.startsWith(`In ${comparison.year}, Italy spends `));
});

void test("la frase d'apertura con un lato solo nomina l’UE-27 nella parte che resta", () => {
  const above = must(spendingComparison(synthetic(complete(2024, 2, 1))), "tutte sopra");
  assert.equal(
    must(spendingLead(it, "it-IT", above), "sopra").answer,
    `Nel 2024 l’Italia spende più dell’UE-27 soprattutto in servizi pubblici generali, difesa, ordine pubblico e sicurezza, affari economici, protezione dell’ambiente, abitazioni e servizi collettivi, sanità, cultura, ricreazione e religione, istruzione e protezione sociale, +1,0${NBSP}punti percentuali di PIL ciascuna (prodotto interno lordo: il valore di tutto ciò che il paese produce).`
  );
  const below = must(spendingComparison(synthetic({ ...complete(2024, 1, 2), GF07: { IT: { 2024: 1 }, EU27_2020: { 2024: 3 } } })), "tutte sotto");
  assert.equal(
    must(spendingLead(it, "it-IT", below), "sotto").answer,
    `Nel 2024 l’Italia spende rispetto all’UE-27 meno soprattutto in sanità, −2,0${NBSP}punti percentuali di PIL (prodotto interno lordo: il valore di tutto ciò che il paese produce).`
  );
  assert.equal(spendingLead(it, "it-IT", must(spendingComparison(synthetic(complete(2024, 1, 1))), "pari")), null);
});
