import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  chartNoteCaption,
  debtShareNote,
  denseYears,
  growthFallNote,
  labourEmployedNote,
  largestStep,
  pensionsSpendNote,
  quarterlyFall
} from "../src/site/chart-notes.ts";
import { moneyFormatters, perResidentLine, perResidentMethod, spendingPerResident, translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { comeVaWords, quarterPeriod } from "../src/site/come-va-model.ts";
import { decodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { type SnapshotGuard, isComeVaSnapshot, isDebtSnapshot, isEuropeWireSnapshot, isPensionsSnapshot, isStateAccountSnapshot } from "../src/site/types.ts";

// Le note sui salti (src/site/chart-notes.ts) e la spesa per abitante della home (leads.ts): ogni cifra
// si ricalcola qui dallo snapshot, per un'altra strada (un ciclo sulle righe, non la funzione del
// sito), e si confronta con quella che il sito scrive.
const IT = translator({});
const ENGLISH = translator(EN);
const money = moneyFormatters("it-IT");

function snapshot<T>(file: string, guard: SnapshotGuard<T>): T {
  const payload: unknown = JSON.parse(readFileSync(new URL(`../public/data/${file}`, import.meta.url), "utf8"));
  assert.ok(guard(payload), `${file} fuori forma`);
  return payload;
}

// La variazione più ampia fra due anni consecutivi, cercata a mano su tutte le coppie.
function widestYearStep(rows: readonly { readonly year: number; readonly value: number }[]): { readonly year: number; readonly change: number } {
  let best = { year: Number.NaN, change: 0 };
  for (const after of rows) {
    const before = rows.find(row => row.year === after.year - 1);
    if (before === undefined) continue;
    const change = after.value - before.value;
    if (Math.abs(change) > Math.abs(best.change)) best = { year: after.year, change };
  }
  return best;
}

void test("largestStep sceglie la variazione più ampia e salta i passi che toccano un buco", () => {
  assert.deepEqual(largestStep([1, 2, 10, 9]), { index: 2, change: 8 });
  assert.deepEqual(largestStep([10, 1, 2]), { index: 1, change: -9 });
  // Fra 1 e 30 c'è un buco: quel passo non è «in un anno» e non conta.
  assert.deepEqual(largestStep([1, null, 30, 31]), { index: 3, change: 1 });
  assert.equal(largestStep([5]), null);
  assert.equal(largestStep([]), null);
  assert.deepEqual(
    denseYears(
      [
        { year: 2000, v: 1 },
        { year: 2002, v: 3 }
      ],
      row => row.v
    ),
    { years: [2000, 2001, 2002], values: [1, null, 3] }
  );
});

void test("quarterlyFall trova il calo percentuale più forte e niente se la serie non scende", () => {
  assert.deepEqual(quarterlyFall([100, 90, 99, 98]), { index: 1, change: -10 });
  assert.equal(quarterlyFall([100, 101, 102]), null);
});

void test("la nota della spesa pensionistica è la variazione più ampia fra due anni, in euro come pubblicati", () => {
  const data = snapshot("pensions.json", isPensionsSnapshot);
  const expected = widestYearStep(data.expenditure.filter(row => Number.isFinite(row.total)).map(row => ({ year: row.year, value: row.total })));
  const note = pensionsSpendNote(IT, money, data);
  assert.ok(note !== null);
  assert.equal(note.year, expected.year);
  const billions = (Math.abs(expected.change) / 1e9).toFixed(1).replace(".", ",");
  assert.equal(note.text, `${expected.year}: ${expected.change > 0 ? "+" : "−"}${billions}\u00a0mld\u00a0€ in un anno`);
  assert.match(note.aria, /calcolo del portale/);
  assert.match(note.aria, new RegExp(`dal ${expected.year - 1} al ${expected.year}`));
  // Nessuna causa: la nota dice solo che cosa fa il dato.
  assert.doesNotMatch(note.aria, /perché|a causa|pandemi|crisi|riforma/i);
});

void test("la nota del debito è la variazione più ampia della quota sul PIL, dalle due quote pubblicate", () => {
  const data = snapshot("debt.json", isDebtSnapshot);
  const expected = widestYearStep(data.stock.filter(row => Number.isFinite(row.gdpShare)).map(row => ({ year: row.year, value: row.gdpShare })));
  const note = debtShareNote(IT, money, data);
  assert.ok(note !== null);
  assert.equal(note.year, expected.year);
  const points = (Math.round(Math.abs(expected.change) * 10) / 10).toFixed(1).replace(".", ",");
  assert.equal(note.text, `${expected.year}: ${expected.change > 0 ? "+" : "−"}${points}\u00a0punti in un anno`);
  assert.match(note.aria, /punti percentuali/);
  assert.doesNotMatch(note.aria, /perché|a causa|pandemi|crisi/i);
});

void test("la nota del debito non c'è quando la variazione più ampia, arrotondata al decimo, è zero", () => {
  const data = snapshot("debt.json", isDebtSnapshot);
  const first = data.stock[0];
  assert.ok(first !== undefined);
  // Quote ferme, o che si muovono meno di mezzo decimo: nessun «−0,0 punti» e nessun «scende di 0».
  const flat = { ...data, stock: [first, { ...first, year: first.year + 1 }] };
  assert.equal(debtShareNote(IT, money, flat), null);
  const tiny = { ...data, stock: [first, { ...first, year: first.year + 1, gdpShare: first.gdpShare - 0.04 }] };
  assert.equal(debtShareNote(IT, money, tiny), null);
});

void test("la nota degli occupati è la variazione più ampia fra due trimestri", () => {
  const data = snapshot("come-va.json", isComeVaSnapshot);
  const values = data.labour.employed;
  let best = { index: -1, change: 0 };
  values.forEach((value, index) => {
    const before = values[index - 1];
    if (index === 0 || before === undefined) return;
    if (Math.abs(value - before) > Math.abs(best.change)) best = { index, change: value - before };
  });
  const note = labourEmployedNote(IT, { words: comeVaWords(IT, "it-IT"), period: quarterPeriod }, data);
  assert.ok(note !== null);
  assert.equal(note.key, data.labour.quarters[best.index]);
  const [year, quarter] = note.key.split("-Q");
  // Migliaia di persone: sopra il milione, in milioni con un decimale.
  const amount =
    Math.abs(best.change) >= 1000
      ? `${(Math.abs(best.change) / 1000).toFixed(1).replace(".", ",")}\u00a0mln`
      : `${Math.round(Math.abs(best.change))}\u00a0mila`;
  assert.equal(note.text, `T${quarter} ${year}: ${best.change > 0 ? "+" : "−"}${amount} in un trimestre`);
  assert.doesNotMatch(note.aria, /perché|a causa|pandemi|crisi/i);
});

void test("la nota del PIL è il calo percentuale più forte fra due trimestri dell'Italia", () => {
  const data = snapshot("come-va.json", isComeVaSnapshot);
  const series = data.gdp.series["IT"] ?? [];
  let best = { index: -1, change: 0 };
  series.forEach((value, index) => {
    const before = series[index - 1];
    if (index === 0 || value == null || before == null) return;
    const change = (value / before - 1) * 100;
    if (change < best.change) best = { index, change };
  });
  const note = growthFallNote(IT, { words: comeVaWords(IT, "it-IT"), period: quarterPeriod }, data);
  assert.ok(note !== null);
  assert.equal(note.key, data.gdp.quarters[best.index]);
  assert.ok(note.text.endsWith(`: −${Math.abs(best.change).toFixed(1).replace(".", ",")}%`), note.text);
  assert.match(note.aria, /fra due trimestri/);
  assert.doesNotMatch(note.aria, /perché|a causa|pandemi|crisi/i);
});

void test("le note hanno la traduzione inglese con le stesse cifre", () => {
  const data = snapshot("come-va.json", isComeVaSnapshot);
  const english = labourEmployedNote(ENGLISH, { words: comeVaWords(ENGLISH, "en-GB"), period: quarterPeriod }, data);
  assert.ok(english !== null);
  assert.match(english.text, /in one quarter$/);
  assert.equal(chartNoteCaption(ENGLISH), "Note on the chart: a portal calculation.");
});

void test("la spesa per abitante della home: spese autorizzate e residenti al 1° gennaio dello stesso anno", () => {
  const account = snapshot("state-account.json", isStateAccountSnapshot);
  const europe = decodeEuropeSnapshot(snapshot("europe.json", isEuropeWireSnapshot));
  const population = (year: number): { readonly value: number | null; readonly flag: string } | undefined =>
    europe.series.populationJanuary?.NR?.["IT"]?.[String(year)];
  const figure = spendingPerResident(account, population);
  assert.ok(figure !== null, "la spesa per abitante deve esserci per l'ultimo anno del conto");
  const row = account.series.at(-1);
  assert.ok(row !== undefined);
  // Stesso anno per i due ingressi, e la popolazione senza segnalazioni della fonte.
  assert.equal(figure.year, row.year);
  const residents = population(row.year);
  assert.ok(residents?.value != null && residents.flag === "");
  assert.equal(figure.population, residents.value);
  assert.equal(figure.perResident, Math.round(row.actual.finalSpending / residents.value / 10) * 10);
  assert.equal(figure.perResident % 10, 0);
  const line = perResidentLine(IT, money, figure);
  assert.match(line, /spese autorizzate per abitante · calcolo del portale$/);
  assert.match(perResidentMethod(IT, money, figure, "14 agosto 2026", "5 settembre 2026"), /demo_pjan/);
  // Una popolazione segnalata (provvisoria, interruzione di serie) o mancante: niente riga.
  assert.equal(
    spendingPerResident(account, () => ({ value: 59_000_000, flag: "p" })),
    null
  );
  assert.equal(
    spendingPerResident(account, () => undefined),
    null
  );
});
