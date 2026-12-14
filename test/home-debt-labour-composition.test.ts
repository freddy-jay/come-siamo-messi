import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  HOME_MISSIONS,
  HOME_TAX_PILES,
  homeClasses,
  homeCoverage,
  homeHeights,
  homeWidths,
  homeTexts,
  homeMissions,
  homeTaxes
} from "../src/site/home-model.ts";
import { stateMissions } from "../src/site/budget-items.ts";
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

void test("home: the receipt, the piles and the tables close on the official totals, and a surplus fills the bar", async () => {
  const raw: unknown = JSON.parse(await readFile(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
  assert.ok(isStateAccountSnapshot(raw));
  const row = must(raw.series.at(-1), "latest account");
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
    // Il disegno: le parti riempiono il totale sui valori pieni, e le cifre scritte sommano a 100.
    assert.ok(Math.abs(item.parts.reduce((sum, part) => sum + part.amount, 0) - expected) < 1, "the parts exhaust the official total");
    assert.ok(Math.abs(item.parts.reduce((sum, part) => sum + part.share, 0) - 100) < 1e-6, "the full shares make 100");
    assert.equal(
      item.parts.reduce((sum, part) => sum + Math.round(part.figure * 10), 0),
      1000,
      "the printed figures add up to 100.0"
    );
    assert.ok(
      item.parts.every(part => Math.abs(part.figure - part.share) <= 0.25),
      "a printed figure never moves more than the rounding of the others"
    );
    assert.ok(
      item.parts.every(part => part.summed || Math.abs(part.figure - Math.round(part.share * 10) / 10) < 1e-9),
      "only the summed part absorbs the rounding"
    );
    const [answer] = item.parts;
    assert.ok(
      item.parts.filter(part => !part.summed).every(part => part.amount <= must(answer, "answer").amount),
      "the answer is the largest single item"
    );
  }
  const texts = must(homeTexts(t, formatters, raw), "home texts");
  // Lo scontrino della domanda 2: otto righe e quella che somma le altre, barrette sulla missione più
  // grande; la riga che somma gli altri capitoli è un totale parziale e non ha barretta.
  const widths = must(homeWidths(t, formatters, raw), "home widths");
  const missions = must(homeMissions(t, formatters, row), "missions");
  assert.equal(missions.parts.length, HOME_MISSIONS + 1);
  const longest = Math.max(...missions.parts.filter(part => !part.summed).map(part => part.share));
  assert.equal(widths["home-line-rest"], undefined, "the summed line has no bar");
  for (const [index, part] of missions.parts.entries()) {
    const key = part.summed ? "home-line-rest" : `home-line-${String(index + 1)}`;
    if (!part.summed) assert.ok(Math.abs(parseFloat(must(widths[key], key)) - (part.share / longest) * 100) < 0.06, `${key}: the bar is as long as its share`);
    assert.match(must(texts[`${key}-amount`], key), /mld/);
    assert.match(must(texts[`${key}-value`], key), /^\d+,\d$/);
  }
  assert.equal(texts["home-receipt-total"], "100,0\u00a0€");
  assert.match(must(texts["home-missions-value"], "answer"), /^\d+,\d\u00a0€$/);
  assert.equal(missions.others.length, stateMissions(row).length - HOME_MISSIONS, "every other chapter is listed behind the last line");
  // Le pile della domanda 3: ognuna alta quante monete dice la sua parte piena, senza minimo.
  const heights = must(homeHeights(t, formatters, raw), "home heights");
  const taxes = must(homeTaxes(t, formatters, row), "taxes");
  assert.equal(taxes.parts.length, HOME_TAX_PILES);
  for (const [index, part] of taxes.parts.entries()) {
    assert.equal(heights[`home-tax-pile-${String(index + 1)}`], `calc(${String(Math.round(part.share * 100) / 100)} * var(--coin))`);
  }
  const classes = must(homeClasses(t, formatters, raw), "home classes");
  assert.equal(classes["home-tax-pile-1"], "coin-stack is-answer");
  assert.equal(classes["home-line-1"], "receipt-line is-answer");
  assert.equal(classes["home-line-rest"], "receipt-line is-rest");
  // La barra di 100: la parte piena sono le entrate ogni 100 euro di spese, con un decimale, e il
  // tratteggio quello che resta da finanziare.
  const coverage = must(homeCoverage(row), "coverage");
  assert.equal(coverage.share, (row.actual.finalRevenue / row.actual.finalSpending) * 100);
  const fill = parseFloat(must(widths["home-cover-fill"], "fill"));
  assert.equal(fill, Math.round(coverage.share * 10) / 10);
  assert.ok(Math.abs(fill + parseFloat(must(widths["home-cover-rest"], "rest")) - 100) < 1e-9, "filled and hatched make the whole bar");
  assert.match(must(texts["home-cover-rest"], "rest"), /^\d+,\d\u00a0€ da finanziare: \d+,\d\u00a0mld\u00a0€$/);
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
