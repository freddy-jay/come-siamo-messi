import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { homeCoverage, homeHeights, homeWidths, homeTexts, homeMissions, homeTaxes } from "../src/site/home-model.ts";
import { debtHolders, debtInstruments, debtMaturity, type DebtHolders, type DebtSplit } from "../src/site/debt-model.ts";
import { labourHeights, labourWidths } from "../src/site/labour-model.ts";
import { PEOPLE_PER_ROW } from "../src/site/people-rows.ts";
import { isStateAccountSnapshot, isDebtSnapshot, isComeVaSnapshot, type DebtSnapshot } from "../src/site/types.ts";
import { moneyFormatters, translator } from "../src/site/leads.ts";
import { must } from "../src/site/errors.ts";

const t = translator({});
const formatters = moneyFormatters("it-IT");

function closes(rows: readonly { readonly width: number; readonly offset: number }[]): void {
  let right = 100;
  for (const row of rows) {
    assert.ok(Math.abs(row.offset + row.width - right) < 0.11, "each part ends where the previous one starts");
    assert.ok(row.offset >= 0 && row.width >= 0);
    right = row.offset;
  }
  assert.equal(right, 0, "parts exhaust the total");
}

void test("home: the boxes and the tables close on the official totals, and a surplus fills the bar", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
  assert.ok(isStateAccountSnapshot(raw));
  const row = must(raw.series.at(-1), "latest account");
  const tenths = (value: number): number => Math.round(value / 100_000_000);
  for (const [breakdown, expected] of [
    [homeMissions(t, formatters, row), row.actual.finalSpending],
    [homeTaxes(t, formatters, row), row.actual.finalRevenue]
  ] as const) {
    const item = must(breakdown, "complete breakdown");
    assert.equal(item.total, expected);
    // La tabella dei dettagli: le righe e quello che resta sommano al totale ufficiale, sugli importi pieni.
    const listed = [...item.rows, ...item.remainders].reduce((sum, part) => sum + part.amount, 0);
    assert.ok(Math.abs(listed - expected) < 1, "the table rows exhaust the official total");
    assert.ok(item.remainders.every(part => part.amount >= 0));
    // Il riquadro: le fasce riempiono il totale sui valori pieni, e le cifre scritte sommano al totale scritto.
    const bands = [item.lead, ...item.side];
    assert.ok(Math.abs(bands.reduce((sum, band) => sum + band.value, 0) - expected) < 1, "the bands exhaust the official total");
    assert.equal(
      bands.reduce((sum, band) => sum + tenths(band.figure), 0),
      tenths(expected),
      "the printed figures add up to the printed total"
    );
    assert.ok(
      bands.every(band => Math.abs(band.figure - band.value) <= 250_000_000),
      "a printed figure never moves more than the rounding of the others"
    );
    assert.ok(
      item.tiles.side.filter(tile => tile.keys.length === 1).every(tile => tile.value <= item.tiles.lead.value),
      "the answer band is the largest single item"
    );
  }
  // Le altezze: la prima fascia sulla base del riquadro, le altre sul resto, che riempiono.
  const heights = must(homeHeights(t, formatters, raw), "home heights");
  for (const [prefix, side] of [
    ["home-missions", 4],
    ["home-taxes", 3]
  ] as const) {
    const lead = parseFloat(must(heights[`${prefix}-lead`], "lead height"));
    assert.ok(lead > 0 && lead < 100);
    const rest = Array.from({ length: side }, (_, index) => parseFloat(must(heights[`${prefix}-side-${String(index + 1)}`], "side height")));
    assert.ok(Math.abs(rest.reduce((sum, part) => sum + part, 0) - 100) < 0.11 * side, "the side bands fill what is left under the first");
  }
  // La barra di 100: la parte piena sono le entrate ogni 100 euro di spese, con un decimale, e il
  // tratteggio quello che resta da finanziare.
  const coverage = must(homeCoverage(row), "coverage");
  assert.equal(coverage.share, (row.actual.finalRevenue / row.actual.finalSpending) * 100);
  const widths = must(homeWidths(t, formatters, raw), "home widths");
  const fill = parseFloat(must(widths["home-cover-fill"], "fill"));
  assert.equal(fill, Math.round(coverage.share * 10) / 10);
  assert.ok(Math.abs(fill + parseFloat(must(widths["home-cover-rest"], "rest")) - 100) < 1e-9, "filled and hatched make the whole bar");
  assert.match(must(must(homeTexts(t, formatters, raw), "texts")["home-cover-rest"], "rest"), /^\d+,\d\u00a0€ da finanziare$/);
  const surplus = {
    ...raw,
    series: [...raw.series.slice(0, -1), { ...row, actual: { ...row.actual, finalRevenue: row.actual.finalSpending + 100_000_000_000 } }]
  };
  const surplusWidths = must(homeWidths(t, formatters, surplus), "surplus widths");
  assert.deepEqual([surplusWidths["home-cover-fill"], surplusWidths["home-cover-rest"]], ["100%", "0%"], "a surplus fills the bar, never more than 100");
  const surplusTexts = must(homeTexts(t, formatters, surplus), "surplus texts");
  assert.match(must(surplusTexts["home-lead"], "lead"), /le entrate coprono le spese/);
  assert.match(must(surplusTexts["home-cover-detail"], "detail"), /le entrate superano le spese di 100,0\u00a0mld\u00a0€/);
  assert.doesNotMatch(must(surplusTexts["home-cover-detail"], "detail"), /restano da finanziare/);
  assert.equal(surplusTexts["home-cover-rest"], "", "nothing is left to finance, so nothing is written under the bar");
  assert.equal(homeCoverage({ ...row, actual: { ...row.actual, finalSpending: 0 } }), null, "no share on a zero base");
  const missing = { ...row, deepDetailsUnavailable: { currentSpending: { missing: "missing-source-values" as const } } };
  assert.equal(homeMissions(t, formatters, missing), null, "missing mission detail is not filled with a fabricated remainder");
});

void test("debt parts use their own composition, independent of the historical stock release", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/debt.json", import.meta.url), "utf8"));
  assert.ok(isDebtSnapshot(raw));
  for (const model of [debtHolders, debtInstruments, debtMaturity]) {
    const result: DebtHolders | DebtSplit = must<DebtHolders | DebtSplit>(model(t, formatters, raw), "debt composition");
    closes(result.bars);
    assert.ok(result.total > 0);
    const changed: DebtSnapshot = { ...raw, stock: raw.stock.map(row => ({ ...row, euro: row.euro * 2 })) };
    assert.equal(must<DebtHolders | DebtSplit>(model(t, formatters, changed), "different stock vintage").total, result.total);
  }
});

void test("labour composition: three disjoint groups of figures that exhaust the 100 people", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(raw));
  // I tre gruppi sono figure che si contano, venti per riga: le righe piene (altezze) e l'ultima riga
  // (larghezze) di ogni gruppo danno le sue persone su 100 arrotondate all'unità, e i tre gruppi insieme
  // fanno le 100 persone entro l'arrotondamento.
  const heights = must(labourHeights(raw), "labour heights");
  const widths = must(labourWidths(raw), "labour widths");
  const parts = ["employed", "inactive", "looking"].map(key => {
    const rows = Number(must(/^calc\((\d+) \* var\(--person-row\)\)$/.exec(must(heights[`labour-crowd-${key}`], "height"))?.[1], "full rows"));
    return rows * PEOPLE_PER_ROW + (parseFloat(must(widths[`labour-crowd-${key}`], "width")) / 100) * PEOPLE_PER_ROW;
  });
  assert.ok(parts.every(part => part >= 0 && Number.isInteger(Math.round(part * 1e6) / 1e6)));
  assert.ok(Math.abs(parts.reduce((sum, part) => sum + part, 0) - 100) <= 1, "the groups exhaust the 100 people within unit rounding");
});
