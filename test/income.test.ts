import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { INCOME_RANGES, locateIncome, parseIncomeInput, rangeClasses, rangeOf } from "../src/site/income-classes.ts";
import {
  ageRows,
  ageShares,
  classMean,
  distributionFigures,
  drawnAgeShares,
  groupMean,
  incomeClasses,
  incomeFigures,
  incomeTables,
  incomeTexts,
  incomeWidths,
  placeIncome,
  placementText,
  quantileSpan
} from "../src/site/income-model.ts";
import { countBounds, nationalBounds } from "../src/site/income-counts.ts";
import { GRID_COLUMNS, gridRuns } from "../src/site/people-rows.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { AMOUNT_COLUMN, parseIncomeCsv, parseAgeTotals, validateIncomeSnapshot, officialFinanceUrl, SOURCES } from "../scripts/sync-income.ts";
import { isIncomeSnapshot, type IncomeSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { numberFormat } from "../src/site/text.ts";

const bands = [
  { lower: null, upper: -1000 },
  { lower: -1000, upper: 0 },
  { lower: 0, upper: 0 },
  { lower: 0, upper: 1000 },
  { lower: 1000, upper: 2000 },
  { lower: 2000, upper: null }
] as const;

const it = translator({});
const en = translator(EN);

async function readIncomeSnapshot(): Promise<IncomeSnapshot> {
  const path = "public/data/income.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  validateIncomeSnapshot(parsed);
  if (!isIncomeSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot income.json non nella forma attesa");
  return parsed;
}

// ---------------------------------------------------------------------------------------------------
// Classi e celle nascoste
// ---------------------------------------------------------------------------------------------------

void test("le classi coprono perdite, zero, limiti e la coda aperta; un importo non finito non ha classe", () => {
  for (const [amount, expected] of [
    [-2000, 0],
    [-1000, 1],
    [-1, 1],
    [0, 2],
    [1, 3],
    [1000, 3],
    [1001, 4],
    [2000, 4],
    [1e12, 5]
  ]) {
    assert.equal(locateIncome(bands, amount), expected);
  }
  for (const invalid of [NaN, Infinity, -Infinity, "30000", null]) assert.throws(() => locateIncome(bands, invalid));
});

void test("una cella nascosta non è zero e il residuo si assegna una volta sola all'insieme delle celle nascoste", () => {
  const suppressed = { total: 100, counts: [0, 2, 8, null, null, 20] };
  // Il residuo è 70: una cella nascosta da sola può averne da 0 a 70, le due insieme esattamente 70.
  assert.deepEqual(countBounds(suppressed, [3]), [0, 70]);
  assert.deepEqual(countBounds(suppressed, [4]), [0, 70]);
  assert.deepEqual(countBounds(suppressed, [3, 4]), [70, 70]);
  assert.deepEqual(countBounds(suppressed, [0, 1, 2]), [10, 10]);
  // La somma dei minimi delle fasce più il residuo fa il totale: il residuo non si conta due volte.
  const low = [[0, 1, 2], [3], [4], [5]].reduce((sum, indices) => sum + countBounds(suppressed, indices)[0], 0);
  assert.equal(low + 70, 100);
});

void test("il quantile è un intervallo di classi, mai un importo interpolato", () => {
  const group = { total: 100, counts: [0, 2, 8, 40, 30, 20] };
  // Cumulati: 0, 2, 10, 50, 80, 100. Il 10° contribuente sta in «zero», il 50° nella classe 0–1.000.
  assert.deepEqual(quantileSpan(bands, group, 0.1), { first: 2, last: 2, lower: 0, upper: 0 });
  assert.deepEqual(quantileSpan(bands, group, 0.5), { first: 3, last: 3, lower: 0, upper: 1000 });
  assert.deepEqual(quantileSpan(bands, group, 0.9), { first: 5, last: 5, lower: 2000, upper: null });
  // Con due celle nascoste (residuo 70) la mediana può cadere in 0–1.000 o in 1.000–2.000.
  const hidden = { total: 100, counts: [0, 2, 8, null, null, 20] };
  assert.deepEqual(quantileSpan(bands, hidden, 0.5), { first: 3, last: 4, lower: 0, upper: 2000 });
});

void test("la media del gruppo solo con conteggi e ammontari tutti pubblicati", () => {
  const base = { key: "x", total: 10, counts: [0, 0, 2, 3, 5, 0], amounts: [0, 0, 0, 1500, 7500, 0] };
  assert.equal(groupMean(base), 900);
  assert.equal(groupMean({ ...base, amounts: [0, 0, 0, null, 7500, 0], counts: [0, 0, 2, null, 5, 0] }), null);
  // I conteggi che non tornano con il totale non danno una media.
  assert.equal(groupMean({ ...base, total: 11 }), null);
});

// ---------------------------------------------------------------------------------------------------
// La ricerca della classe: i confini della consegna
// ---------------------------------------------------------------------------------------------------

void test("il campo: vuoto, testo che non è un importo, separatori della lingua e meno vero", () => {
  assert.deepEqual(parseIncomeInput("", "it-IT"), { kind: "empty" });
  assert.deepEqual(parseIncomeInput("   ", "it-IT"), { kind: "empty" });
  assert.deepEqual(parseIncomeInput("€", "it-IT"), { kind: "empty" });
  for (const text of ["abc", "20.00", "--5", "3e4", "20.000.5", "1.0000"]) assert.equal(parseIncomeInput(text, "it-IT").kind, "invalid", text);
  // In italiano la virgola separa i decimali: «1,5» è uno e mezzo.
  assert.deepEqual(parseIncomeInput("1,5", "it-IT"), { kind: "value", value: 1.5 });
  assert.deepEqual(parseIncomeInput("−2.000", "it-IT"), { kind: "value", value: -2000 });
  assert.deepEqual(parseIncomeInput("-1.000", "it-IT"), { kind: "value", value: -1000 });
  assert.deepEqual(parseIncomeInput("1.000.000 €", "it-IT"), { kind: "value", value: 1_000_000 });
  assert.deepEqual(parseIncomeInput("20.000,50", "it-IT"), { kind: "value", value: 20_000.5 });
  assert.deepEqual(parseIncomeInput("-0", "it-IT"), { kind: "value", value: 0 });
  assert.deepEqual(parseIncomeInput("20,000", "en-GB"), { kind: "value", value: 20_000 });
  assert.deepEqual(parseIncomeInput("€20,000.50", "en-GB"), { kind: "value", value: 20_000.5 });
  // Oltre i centesimi non è un importo in euro, e così si fermano le cifre scritte con i separatori
  // dell'altra lingua: «40.000» in inglese non diventa quaranta euro, «40,000» in italiano neppure.
  assert.deepEqual(parseIncomeInput("20.000", "en-GB"), { kind: "invalid", reason: "cents" });
  assert.deepEqual(parseIncomeInput("40.000", "en-GB"), { kind: "invalid", reason: "cents" });
  assert.deepEqual(parseIncomeInput("40000,001", "it-IT"), { kind: "invalid", reason: "cents" });
  assert.deepEqual(parseIncomeInput("40,000", "it-IT"), { kind: "invalid", reason: "cents" });
  assert.deepEqual(parseIncomeInput("abc", "it-IT"), { kind: "invalid", reason: "format" });
  assert.deepEqual(parseIncomeInput("40000,01", "it-IT"), { kind: "value", value: 40_000.01 });
  assert.deepEqual(parseIncomeInput("40000.5", "en-GB"), { kind: "value", value: 40_000.5 });
  // Gli importi della consegna di revisione si leggono tutti, in tutte e due le lingue.
  for (const [text, value] of [
    ["−1500", -1500],
    ["0", 0],
    ["40000", 40_000],
    ["43000", 43_000],
    ["400000", 400_000]
  ] as const) {
    assert.deepEqual(parseIncomeInput(text, "it-IT"), { kind: "value", value }, text);
    assert.deepEqual(parseIncomeInput(text, "en-GB"), { kind: "value", value }, text);
  }
});

void test("ricerca della classe: ogni confine della consegna cade nella classe e nella fascia giuste", async () => {
  const data = await readIncomeSnapshot();
  const cases: readonly (readonly [string, string, number])[] = [
    ["−2.000", "minore di -1.000", 0],
    ["-1.000", "da -1.000 a 0", 0],
    ["0", "zero", 0],
    ["1.000", "da 0 a 1.000", 0],
    ["20.000", "da 15.000 a 20.000", 0],
    ["20.001", "da 20.000 a 26.000", 1],
    ["29.000", "da 26.000 a 29.000", 1],
    ["30.000", "da 29.000 a 35.000", 1],
    ["35.000", "da 29.000 a 35.000", 1],
    ["35.001", "da 35.000 a 40.000", 2],
    ["100.000", "da 90.000 a 100.000", 3],
    ["1.000.000", "oltre 300.000", 4]
  ];
  for (const [text, label, range] of cases) {
    const parsed = parseIncomeInput(text, "it-IT");
    if (parsed.kind !== "value") assert.fail(`${text}: non letto come importo`);
    const place = placeIncome(data, parsed.value);
    assert.equal(place.band.label, label, text);
    assert.equal(place.range, range, `${text}: fascia della prima domanda`);
    const result = placementText(it, "it-IT", data, parsed.value);
    assert.ok(result.title.endsWith(`classe «${label}»`), result.title);
    // Nessuna posizione dentro la classe, nessun percentile.
    for (const line of [result.title, ...result.lines]) assert.doesNotMatch(line, /%|su 10|meno di te|percentil/, line);
    // La posizione disegnata: classi intere, le tre parti fanno 100 entro le celle nascoste, la classe
    // dentro la fascia della prima domanda.
    const position = must(result.position, `${text}: posizione`);
    assert.ok(position.below.drawn <= position.below.low + 1e-9 && position.inside.drawn <= position.inside.low + 1e-9);
    assert.ok(
      Math.abs(position.below.low + position.inside.low + position.above.low - 100) < 0.01 ||
        position.below.low + position.inside.low + position.above.low <= 100
    );
    assert.ok(position.below.high + position.inside.high + position.above.high >= 100 - 1e-9);
    assert.ok(
      position.bandStart <= position.below.drawn + 1e-9 && position.bandStart + position.bandWidth >= position.below.drawn + position.inside.drawn - 1e-9
    );
    assert.ok(result.band.startsWith("Fascia "), result.band);
  }
  // L'intervallo disegnato: il limite basso escluso e l'alto incluso, come nei nomi MEF.
  assert.deepEqual(placementText(it, "it-IT", data, 45_000).limits, ["40.000\u00a0€ escluso", "50.000\u00a0€ incluso"]);
  assert.equal(placementText(it, "it-IT", data, 1_000_000).limits, null, "la classe aperta non ha un intervallo");
  // I limiti inclusivi e esclusivi come nei nomi MEF: lo stesso confine apre e chiude due classi diverse.
  assert.equal(rangeOf(20_000), 0);
  assert.equal(rangeOf(20_000.01), 1);
  assert.equal(rangeOf(100_000), 3);
  assert.equal(rangeOf(100_000.01), 4);
});

void test("la classe di un importo dice i suoi contribuenti, con l'intervallo dove ci sono celle nascoste, e la media solo se completa", async () => {
  const data = await readIncomeSnapshot();
  // 30.000: tutte le celle pubblicate, una cifra sola e la media.
  const full = placeIncome(data, 30_000);
  assert.equal(full.count[0], full.count[1]);
  const expectedMean =
    data.groups.reduce((sum, group) => sum + must(group.amounts[full.classIndex], "ammontare"), 0) /
    data.groups.reduce((sum, group) => sum + must(group.counts[full.classIndex], "conteggio"), 0);
  assert.equal(full.mean, expectedMean);
  assert.ok(full.mean > 29_000 && full.mean <= 35_000, "la media della classe sta dentro la classe");
  // Una classe con celle nascoste (da 75.000 a 80.000): un intervallo e nessuna media.
  const hiddenIndex = data.bands.findIndex(band => band.label === "da 75.000 a 80.000");
  assert.ok(
    data.groups.some(group => group.counts[hiddenIndex] === null),
    "la classe ha celle nascoste"
  );
  const hidden = placeIncome(data, 78_000);
  assert.ok(hidden.count[0] < hidden.count[1], "intervallo");
  assert.equal(hidden.mean, null);
  assert.equal(classMean(data, hiddenIndex), null);
  const text = placementText(it, "it-IT", data, 78_000).lines.join(" ");
  assert.match(text, /fra [\d.]+ e [\d.]+ contribuenti/);
  assert.match(text, /non si può calcolare/);
  // La classe aperta in alto non inventa un massimo.
  const top = placementText(it, "it-IT", data, 1_000_000);
  assert.match(must(top.lines[0], "limiti"), /non ha un limite superiore/);
});

// ---------------------------------------------------------------------------------------------------
// Lo snapshot e le figure della pagina
// ---------------------------------------------------------------------------------------------------

void test("cinque fasce disgiunte: ogni classe in una fascia sola, le quote coprono il 100%", async () => {
  const data = await readIncomeSnapshot();
  const classes = must(rangeClasses(data.bands), "fasce");
  assert.equal(classes.length, 5);
  assert.deepEqual(
    classes.flat().sort((a, b) => a - b),
    data.bands.map((_, index) => index)
  );
  // Le soglie della consegna: fino a 20 mila, poi 35, 50, 100 e oltre.
  assert.deepEqual(
    INCOME_RANGES.map(range => [range.lower, range.upper]),
    [
      [null, 20_000],
      [20_000, 35_000],
      [35_000, 50_000],
      [50_000, 100_000],
      [100_000, null]
    ]
  );
  const figures = must(distributionFigures(data), "figure");
  const lows = figures.rows.reduce((sum, row) => sum + row.count[0], 0);
  const highs = figures.rows.reduce((sum, row) => sum + row.count[1], 0);
  assert.ok(lows <= data.total && data.total <= highs, `${lows} ≤ ${data.total} ≤ ${highs}`);
  // Per ogni età il residuo (le celle nascoste) si conta una volta sola: nei minimi delle fasce c'è tutto
  // se le celle nascoste stanno in una fascia sola, altrimenti in nessuna.
  for (const group of data.groups) {
    const residual = group.total - group.counts.reduce<number>((n, count) => n + (count ?? 0), 0);
    const low = figures.rows.reduce((sum, row) => sum + countBounds(group, row.classes)[0], 0);
    assert.ok(low === group.total || low === group.total - residual, `${group.key}: ${String(low)} su ${String(group.total)}`);
  }
  for (const row of figures.rows) assert.deepEqual(row.count, nationalBounds(data, row.classes));
  // Una classe tagliata da una soglia non entra: le quote non si scrivono.
  assert.equal(rangeClasses([...data.bands.slice(0, 17), { lower: 19_000, upper: 21_000 }]), null);
});

void test("P10, quartili, mediana e P90 in ordine per ogni età; la media solo dove gli importi sono completi", async () => {
  const data = await readIncomeSnapshot();
  const rows = must(ageRows(data), "età");
  assert.equal(rows.length, data.groups.length);
  for (const row of rows) {
    const order = [row.spans.p10, row.spans.q1, row.spans.median, row.spans.q3, row.spans.p90];
    for (let index = 1; index < order.length; index++) {
      const before = must(order[index - 1], "quantile");
      const after = must(order[index], "quantile");
      assert.ok(before.first <= after.first && before.last <= after.last, `${row.key}: quantili in ordine`);
    }
    const group = must(
      data.groups.find(item => item.key === row.key),
      "gruppo"
    );
    const complete = !group.counts.includes(null) && !group.amounts.includes(null);
    if (!complete) assert.equal(row.mean, null, `${row.key}: importi incompleti, nessuna media`);
    else assert.equal(row.mean, group.amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0) / group.total);
  }
  // I due gruppi completi della dichiarazione 2025, come li riporta la consegna (21.101,97 e 29.192,40 euro).
  if (data.taxYear === 2024) {
    const mean = (key: string): number | null =>
      must(
        rows.find(row => row.key === key),
        key
      ).mean;
    assert.equal(Math.round(must(mean("25 - 44"), "25-44") * 100) / 100, 21_101.97);
    assert.equal(Math.round(must(mean("45 - 64"), "45-64") * 100) / 100, 29_192.4);
    assert.deepEqual(["0 - 14", "15 - 24", "oltre 64"].map(mean), [null, null, null]);
  }
});

void test("le frasi, le altezze, le larghezze e le classi della pagina vengono dallo snapshot, in italiano e in inglese", async () => {
  const data = await readIncomeSnapshot();
  const texts = must(incomeTexts(it, "it-IT", data), "testi");
  const english = must(incomeTexts(en, "en-GB", data), "testi inglesi");
  assert.deepEqual(Object.keys(english).sort(), Object.keys(texts).sort());
  const figures = must(distributionFigures(data), "figure");
  const first = must(figures.rows[0], "prima fascia");
  const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const share = one.format(first.share[0]);
  assert.match(must(texts["inc-lead"], "frase"), new RegExp(`^Nel ${String(data.taxYear)}, su 100 contribuenti, (fra )?${share} `));
  assert.match(must(texts["inc-lead"], "frase"), /hanno dichiarato fino a 20\.000\u00a0euro di reddito\.$/);
  assert.match(must(english["inc-lead"], "frase inglese"), /^In \d{4}, out of 100 taxpayers, (between )?[\d.]+ /);
  // L'anno delle dichiarazioni sta nei dettagli, con il totale ufficiale dei contribuenti.
  assert.ok(must(texts["inc-total-note"], "totale").includes(String(data.declarationYear)));
  assert.ok(must(texts["inc-total-note"], "totale").includes(new Intl.NumberFormat("it-IT").format(data.total)));
  for (const [key, value] of Object.entries(english)) assert.doesNotMatch(value, /\b(contribuenti|anni|classi|fascia|fasce|mediana|calcolo)\b/, key);

  // Una griglia di 100 figure: ogni fascia ha i suoi conteggi pubblicati su 100 del totale ufficiale, con
  // i resti più grandi, e le celle nascoste sono un sesto tratto vuoto, mai assegnato a una fascia.
  const counts = must(incomeFigures(figures), "figure");
  assert.equal(
    counts.reduce((sum, count) => sum + count, 0),
    100
  );
  figures.rows.forEach((row, index) => {
    assert.ok(Math.abs((counts[index] ?? 0) - (row.known / data.total) * 100) < 1, `fascia ${String(index + 1)}`);
  });
  const groupWidths = must(incomeWidths(data), "larghezze");
  must(gridRuns(counts), "righe").forEach((row, line) => {
    row.forEach((cells, group) => {
      assert.equal(groupWidths[`inc-grid-${String(line + 1)}-${String(group + 1)}`], `${String((cells * 100) / GRID_COLUMNS)}%`);
    });
  });
  // Ogni fascia ha la sua cifra con un decimale e la fascia a parole; la prima è la risposta della frase.
  const one1 = (value: number): string => one.format(value);
  if (first.share[0].toFixed(1) === first.share[1].toFixed(1)) assert.equal(texts["inc-band-1-value"], one1(first.share[0]));
  if (data.taxYear === 2024) {
    assert.equal(texts["inc-band-1-name"], "fino a 20.000\u00a0€");
    assert.equal(texts["inc-band-2-name"], "fra 20.000 e 35.000\u00a0€");
    assert.equal(texts["inc-band-5-name"], "oltre 100.000\u00a0€");
    assert.equal(texts["inc-band-4-value"], "5,9");
  }

  // Le età: su 100 contribuenti di ogni età, quanti hanno dichiarato più della soglia della prima fascia.
  // Il disegno parte dai 15 anni; quanti sono i contribuenti più piccoli lo dicono i dettagli.
  assert.equal(must(ageShares(data), "quote per età").length, data.groups.length);
  const shares = must(drawnAgeShares(data), "quote per età disegnate");
  const drawn = data.groups.filter(group => group.key !== "0 - 14");
  assert.deepEqual(
    shares.map(row => row.key),
    drawn.map(group => group.key)
  );
  const children = must(
    data.groups.find(group => group.key === "0 - 14"),
    "0-14 anni"
  );
  assert.ok(must(texts["inc-age-children"], "nota sui bambini").includes(numberFormat("it-IT").format(children.total)));
  const above = must(rangeClasses(data.bands), "fasce").slice(1).flat();
  const widths = must(incomeWidths(data), "larghezze");
  const below = must(rangeClasses(data.bands), "fasce")[0] ?? [];
  shares.forEach((row, index) => {
    const group = must(drawn[index], "età");
    const [low, high] = countBounds(group, above);
    assert.deepEqual(row.share, [(low / group.total) * 100, (high / group.total) * 100]);
    const [lowBelow, highBelow] = countBounds(group, below);
    assert.deepEqual(row.below, [(lowBelow / group.total) * 100, (highBelow / group.total) * 100]);
    // Una barra per età: da sinistra chi ha dichiarato fino alla soglia, da destra chi oltre, ognuno sui
    // soli conteggi pubblicati arrotondati all'unità; quello che il MEF nasconde resta un tratto vuoto.
    assert.equal(widths[`inc-age-${String(index + 1)}-fill`], `${String(Math.round(row.belowKnown))}%`, row.key);
    assert.equal(widths[`inc-age-${String(index + 1)}-rest`], `${String(Math.round(row.known))}%`, row.key);
    assert.ok(Math.round(row.belowKnown) + Math.round(row.known) <= 101, `${row.key}: le due parti non si sovrappongono`);
    assert.ok(row.known <= row.share[0] + 1e-9 && row.belowKnown <= row.below[0] + 1e-9, row.key);
    assert.match(must(texts[`inc-age-${String(index + 1)}-value`], "cifra"), /^\d+(–\d+)? su 100$/);
  });
  for (const value of Object.values(widths)) assert.match(value, /^\d+(\.\d+)?%$/);
  // Una sola età ha il colore della risposta: quella con più contribuenti fino alla soglia, ed è la cifra grande.
  const best = shares.reduce((top, row) => (row.belowKnown > top.belowKnown ? row : top));
  const classes = must(incomeClasses(data), "classi");
  shares.forEach((row, index) => {
    assert.equal(classes[`inc-age-${String(index + 1)}-block`], row === best ? "split-bar is-answer" : "split-bar");
  });
  assert.equal(texts["inc-age-value"], must(texts[`inc-age-${String(shares.indexOf(best) + 1)}-value`], "cifra"));
  assert.equal(texts["inc-age-label"], `${must(texts[`inc-age-${String(shares.indexOf(best) + 1)}-name`], "età")}, nel ${String(data.taxYear)}`);
  assert.equal(texts["inc-age-note"], "contribuenti hanno dichiarato fino a 20.000\u00a0€, più che nelle età successive.");
  assert.ok(
    shares.every(row => row === best || row.below[1] < best.below[0]),
    "la quota più alta lo è anche con le celle nascoste"
  );
  if (data.taxYear === 2024) {
    assert.deepEqual(
      shares.map((_, index) => texts[`inc-age-${String(index + 1)}-value`]),
      ["87 su 100", "51 su 100", "40 su 100", "45 su 100"]
    );
  }
  // Senza le classi (una soglia che ne taglia una) la pagina non scrive le quote per età.
  assert.equal(ageShares({ ...data, bands: [...data.bands.slice(0, 17), { ...must(data.bands[17], "classe"), lower: 19_000, upper: 21_000 }] }), null);

  const tables = must(incomeTables(it, "it-IT", data), "tabelle");
  assert.equal(tables.cells.rows.length, data.bands.length + 1);
  assert.equal(tables.classes.rows.length, data.bands.length);
  // I nomi ufficiali delle classi restano quelli della fonte: nella tabella delle fasce e, anche in
  // inglese, in quella delle classi.
  assert.equal(must(tables.bands.rows[0], "prima fascia")[1], "da «minore di -1.000» a «da 15.000 a 20.000» (17 classi)");
  const englishTables = must(incomeTables(en, "en-GB", data), "tabelle inglesi");
  assert.deepEqual(
    englishTables.classes.rows.map(row => row[0]),
    data.bands.map(band => band.label)
  );
  // Una cella nascosta è «n.d.», non uno zero.
  assert.ok(tables.cells.rows.some(row => row.includes("n.d.")));
});

// ---------------------------------------------------------------------------------------------------
// La sincronizzazione
// ---------------------------------------------------------------------------------------------------

const HEADER = `"Classi di reddito complessivo in euro";"Classi di eta'";"Numero contribuenti";"Reddito complessivo - Frequenza";"${AMOUNT_COLUMN}"`;

void test("il CSV: interi all'italiana, celle nascoste, ammontari in euro anche negativi, colonna cercata per nome", () => {
  const rows = parseIncomeCsv(
    `${HEADER}\r\nda 0 a 1.000;15 - 24;1.234;1.234;517.000\r\nda 1.000 a 1.500;15 - 24;;;\r\nminore di -1.000;15 - 24;11;11;-76.354\r\n`
  );
  assert.deepEqual(rows[0], { band: "da 0 a 1.000", age: "15 - 24", count: 1234, amount: 517000 });
  assert.deepEqual(rows[1], { band: "da 1.000 a 1.500", age: "15 - 24", count: null, amount: null });
  assert.equal(must(rows[2], "riga negativa").amount, -76354);
  assert.throws(() => parseIncomeCsv("wrong;columns\na;b"), /schema/i);
  assert.throws(() => parseIncomeCsv('"Classi di reddito complessivo in euro";"Classi di eta\'";"Numero contribuenti"\na;b;1'), /Ammontare in euro/);
  assert.throws(() => parseIncomeCsv(`${HEADER}\na;b;bad;1;1`), /numero/i);
  assert.throws(() => parseIncomeCsv(`${HEADER}\na;b;1;1;1,5`), /ammontare/i);
  const totals = parseAgeTotals("metadata\nClassi di eta';Codice;Numero contribuenti - Frequenza;\n15 - 24;15 - 24;2.165.187;\nTOTALE;0;42.837.963;\n");
  assert.equal(totals["15 - 24"], 2165187);
});

void test("lo snapshot ufficiale riconcilia i totali, tiene celle nascoste e ammontari in euro", async () => {
  const data = await readIncomeSnapshot();
  assert.equal(data.bands.length, 34);
  assert.equal(data.groups.length, 5);
  assert.equal(
    data.groups.reduce((n, g) => n + g.total, 0),
    data.total
  );
  assert.equal(data.groups.flatMap(g => g.counts).filter(c => c === null).length, 10);
  for (const group of data.groups)
    group.amounts.forEach((amount, index) => {
      assert.equal(amount === null, group.counts[index] === null, `${group.key}: ammontare e conteggio nascosti insieme`);
    });
  assert.throws(() => {
    validateIncomeSnapshot({ ...data, total: data.total + 1 });
  }, /totale/i);
  const broken = {
    ...data,
    groups: data.groups.map((g, i) => (i === 2 ? { ...g, counts: g.counts.map((c, j) => (j === 0 ? -1 : c)) } : g))
  };
  assert.throws(() => {
    validateIncomeSnapshot(broken);
  }, /conteggi/i);
  // Ammontari in migliaia (come nel CSV dell'IRPEF) starebbero sotto il limite della classe: fermati.
  const thousands = { ...data, groups: data.groups.map(g => ({ ...g, amounts: g.amounts.map(a => (a === null ? null : Math.round(a / 1000))) })) };
  assert.throws(() => {
    validateIncomeSnapshot(thousands);
  }, /limiti della classe/);
  const mismatched = { ...data, groups: data.groups.map((g, i) => (i === 3 ? { ...g, amounts: g.amounts.map((a, j) => (j === 5 ? null : a)) } : g)) };
  assert.throws(() => {
    validateIncomeSnapshot(mismatched);
  }, /insieme/);
  const unordered = {
    ...data,
    bands: data.bands.map((band, i) => {
      if (i === 5) return must(data.bands[6], "data.bands[6]");
      if (i === 6) return must(data.bands[5], "data.bands[5]");
      return band;
    })
  };
  assert.throws(() => {
    validateIncomeSnapshot(unordered);
  }, /classi/i);
  assert.throws(() => {
    validateIncomeSnapshot({ ...data, sources: {} });
  }, /fonte/i);
  assert.deepEqual(
    nationalBounds(
      data,
      data.bands.map((_, i) => i)
    ),
    [data.total, data.total]
  );
});

void test("ogni fonte dichiarata in SOURCES passa dal controllo dell'host, senza elenchi paralleli", async () => {
  const data = await readIncomeSnapshot();
  // Una chiave per volta: se la validazione ripercorresse un elenco scritto a mano invece
  // dell'oggetto, una voce dimenticata lascerebbe entrare un indirizzo fuori da finanze.gov.it.
  for (const key of Object.keys(SOURCES)) {
    assert.throws(() => {
      validateIncomeSnapshot({ ...data, sources: { ...data.sources, [key]: "https://example.org/x.csv" } });
    }, /fonte/i);
  }
  // E nemmeno una fonte in più: non è mai passata dal controllo dell'host.
  assert.throws(() => {
    validateIncomeSnapshot({ ...data, sources: { ...data.sources, extra: "https://example.org/x.csv" } });
  }, /fonte/i);
});

void test("accetta solo il dominio ufficiale finanze.gov.it in HTTPS", () => {
  for (const url of Object.values(SOURCES)) assert.equal(officialFinanceUrl(url), url);
  for (const url of [
    "http://www1.finanze.gov.it/x.csv",
    "https://finanze.gov.it.evil.test/x.csv",
    "https://user@www1.finanze.gov.it/x.csv",
    "https://example.org/finanze.gov.it"
  ])
    assert.throws(() => officialFinanceUrl(url));
});
