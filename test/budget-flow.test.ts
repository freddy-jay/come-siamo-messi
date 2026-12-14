import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { budgetFlow, budgetFlowClasses, budgetFlowTexts, budgetFlowWidths, flowLabels } from "../src/site/budget-flow.ts";
import { SANKEY_MIN_WIDTH, budgetSankeySvg, sankeyLayout, spreadLabels, wrapWords } from "../src/site/budget-sankey.ts";
import { must } from "../src/site/errors.ts";
import { moneyFormatters, translator } from "../src/site/leads.ts";
import { isStateAccountSnapshot, type StateAccountRow } from "../src/site/types.ts";

const t = translator({});
const formatters = moneyFormatters("it-IT");
const BILLION = 1_000_000_000;

const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/state-account.json", import.meta.url), "utf8"));
assert.ok(isStateAccountSnapshot(parsed));
const snapshot = parsed;
const base = must(snapshot.series.at(-1), "latest account");

// The 2025 amounts of the State accounts as an acceptance example, written out so the test does not
// move with the next sync; the snapshot is checked separately, on its own identities.
const EXAMPLE_2025: Readonly<StateAccountRow["actual"]> = {
  finalRevenue: 754_645_855_034.31,
  finalSpending: 941_566_015_259,
  netBalance: -186_920_160_224.69,
  primaryBalance: -82_150_660_368.8,
  publicSaving: -35_683_400_659.43,
  currentSpending: 789_055_719_289.74,
  interestSpending: 104_769_499_855.89,
  capitalSpending: 152_510_295_969.26,
  taxRevenue: 651_975_240_057,
  nonTaxRevenue: 101_397_078_573.31,
  assetSaleRevenue: 1_273_536_404
};

function row(actual: Partial<StateAccountRow["actual"]>): StateAccountRow {
  return { ...base, year: 2025, actual: { ...EXAMPLE_2025, ...actual } };
}

const figures = (parts: readonly { readonly key: string; readonly figure: number }[]): Record<string, number> =>
  Object.fromEntries(parts.map(part => [part.key, part.figure]));

void test("budget flow: the 2025 example gives 69.2 + 10.9 + 19.9 and 83.8 + 16.2, and a 3.7 gap on current spending", () => {
  const flow = must(budgetFlow(row({})), "flow");
  assert.deepEqual(figures(flow.sources), { tax: 69.2, other: 10.9, finance: 19.9 });
  assert.deepEqual(figures(flow.uses), { current: 83.8, capital: 16.2 });
  assert.equal(flow.revenueFigure, 80.1);
  assert.equal(flow.currentGapFigure, 3.7);
  assert.ok(Math.abs(flow.currentGap - 34.41 * BILLION) < 0.01 * BILLION);
  // Both sides reconcile in source euros and fill the same frame.
  for (const side of [flow.sources, flow.uses]) {
    assert.ok(Math.abs(side.reduce((sum, part) => sum + part.amount, 0) - flow.frame) < 1);
    assert.ok(Math.abs(side.reduce((sum, part) => sum + part.share, 0) - 100) < 1e-9);
  }
  // Widths are on full amounts, not on the printed tenths.
  const widths = budgetFlowWidths(row({}));
  assert.equal(widths["home-flow-tax"], "69.244%");
  assert.equal(widths["home-flow-other"], "10.904%");
  assert.equal(widths["home-flow-surplus"], "0%");
  const texts = budgetFlowTexts(t, formatters, row({}));
  assert.equal(
    texts["home-flow-current"],
    "Le entrate previste, 80,1\u00a0€, non bastano neanche per le spese correnti, 83,8\u00a0€: mancano 3,7\u00a0€ ogni 100 euro di spese autorizzate, 34,4\u00a0mld\u00a0€. Calcolo del portale."
  );
  // The current-spending comparison is kept apart from the financing gap and from public saving.
  assert.match(texts["home-flow-distinct"] ?? "", /non è il «da finanziare» della domanda 1.*risparmio pubblico del rendiconto \(−35,7\u00a0mld\u00a0€\)/);
  assert.equal(texts["home-flow-finance-label"], "Da finanziare: nuovi prestiti, non entrate");
  const classes = budgetFlowClasses(row({}));
  assert.equal(classes["home-flow-finance"], "flow-part is-source is-hatched");
  assert.equal(classes["home-flow-surplus"], "flow-part is-use is-missing-row");
  assert.equal(classes["home-flow-surplus-row"], "flow-table-row is-missing-row");
});

void test("budget flow: a surplus widens the frame, adds a hatched surplus and leaves nothing to finance", () => {
  const flow = must(
    budgetFlow(
      row({
        finalRevenue: 1_000 * BILLION,
        taxRevenue: 900 * BILLION,
        nonTaxRevenue: 99 * BILLION,
        assetSaleRevenue: 1 * BILLION,
        currentSpending: 800 * BILLION,
        capitalSpending: 141_566_015_259
      })
    ),
    "surplus flow"
  );
  assert.equal(flow.frame, 1_000 * BILLION);
  assert.deepEqual(
    flow.sources.map(part => part.key),
    ["tax", "other"]
  );
  assert.deepEqual(
    flow.uses.map(part => part.key),
    ["current", "capital", "surplus"]
  );
  const surplus = must(
    flow.uses.find(part => part.key === "surplus"),
    "surplus"
  );
  assert.ok(surplus.hatched);
  assert.equal(flow.frameFigure, 106.2);
  assert.equal(surplus.figure, 6.2);
  assert.ok(flow.currentGap < 0);
  assert.match(
    budgetFlowTexts(
      t,
      formatters,
      row({
        finalRevenue: 1_000 * BILLION,
        taxRevenue: 900 * BILLION,
        nonTaxRevenue: 99 * BILLION,
        assetSaleRevenue: 1 * BILLION,
        currentSpending: 800 * BILLION,
        capitalSpending: 141_566_015_259
      })
    )["home-flow-current"] ?? "",
    /coprono le spese correnti/
  );
});

void test("budget flow: a zero part disappears, a missing or unreconciled amount draws nothing", () => {
  const noCapital = must(budgetFlow(row({ currentSpending: 941_566_015_259, capitalSpending: 0 })), "no capital");
  assert.deepEqual(
    noCapital.uses.map(part => part.key),
    ["current"]
  );
  assert.equal(budgetFlow(row({ taxRevenue: Number.NaN })), null);
  assert.equal(budgetFlow(row({ capitalSpending: -1 })), null);
  assert.equal(budgetFlow(row({ finalSpending: 0 })), null);
  // Capital spending that does not match spending minus current spending is a broken account, not a part.
  assert.equal(budgetFlow(row({ capitalSpending: 100 * BILLION })), null);
  assert.equal(budgetFlow(row({ nonTaxRevenue: 50 * BILLION })), null);
  const texts = budgetFlowTexts(t, formatters, row({ capitalSpending: 100 * BILLION }));
  assert.equal(texts["home-flow-tax-hundred"], "");
  assert.match(texts["home-flow-current"] ?? "", /non tornano con i totali/);
});

void test("budget flow: the snapshot reconciles every year it can draw", () => {
  assert.notEqual(budgetFlow(base), null, "the latest year must have its breakdown");
  for (const entry of snapshot.series) {
    const flow = budgetFlow(entry);
    if (flow === null) continue;
    const printed = (parts: readonly { readonly figure: number }[]): number => Math.round(parts.reduce((sum, part) => sum + part.figure, 0) * 10) / 10;
    assert.equal(printed(flow.sources), flow.frameFigure, `${String(entry.year)}: printed sources add up`);
    assert.equal(printed(flow.uses), flow.frameFigure, `${String(entry.year)}: printed uses add up`);
  }
});

void test("budget Sankey: one physical scale for both sides, neutral pool, labels apart, phone fallback", () => {
  const flow = must(budgetFlow(row({})), "flow");
  const labels = flowLabels(t);
  for (const width of [326, 518, 700]) {
    const layout = must(sankeyLayout(flow, width, labels), `layout ${String(width)}`);
    const sources = layout.nodes.filter(node => node.side === "source");
    const uses = layout.nodes.filter(node => node.side === "use");
    const total = (nodes: typeof sources): number => nodes.reduce((sum, node) => sum + node.height, 0);
    assert.ok(Math.abs(total(sources) - layout.pool.height) < 1e-9, "sources fill the pool");
    assert.ok(Math.abs(total(uses) - layout.pool.height) < 1e-9, "uses fill the pool");
    // Ribbon thickness follows the unrounded amount, no minimum for thin flows.
    for (const node of layout.nodes) {
      const part = must(
        [...flow.sources, ...flow.uses].find(item => item.key === node.key),
        node.key
      );
      assert.ok(Math.abs(node.height - (part.share / 100) * layout.pool.height) < 1e-9);
    }
    // Labels on each side never overlap and stay inside the drawing.
    for (const side of [sources, uses]) {
      for (let index = 1; index < side.length; index += 1) {
        const before = must(side[index - 1], "before");
        const current = must(side[index], "current");
        const beforeHeight = (before.label.name.length + before.label.note.length + 1) * 16;
        assert.ok(current.labelTop >= before.labelTop + beforeHeight, `labels apart at ${String(width)}`);
      }
      for (const node of side) assert.ok(node.labelTop >= 0 && node.labelTop + 16 <= layout.height);
    }
  }
  assert.equal(sankeyLayout(flow, SANKEY_MIN_WIDTH - 1, labels), null, "too narrow: keep the bars");
  const svg = must(budgetSankeySvg(t, formatters, row({}), 326), "svg");
  // No per-tax colour: ribbons are one class per side, and the financing ribbon is hatched.
  assert.equal((svg.match(/class="flow-ribbon is-source"/g) ?? []).length, 2);
  assert.equal((svg.match(/class="flow-ribbon is-source is-hatched"/g) ?? []).length, 1);
  assert.equal((svg.match(/class="flow-ribbon is-use"/g) ?? []).length, 2);
  assert.doesNotMatch(svg, /<animate|<title|account-sankey/);
  for (const words of [
    "Imposte",
    "Altre entrate",
    "Da finanziare",
    "Spese correnti",
    "Entrate previste",
    "Spese autorizzate",
    "69,2\u00a0€",
    "19,9\u00a0€",
    "652,0\u00a0mld\u00a0€"
  ])
    assert.ok(svg.includes(words) || svg.replaceAll("</text><text", " ").includes(words), words);
  assert.equal(budgetSankeySvg(t, formatters, row({ capitalSpending: 100 * BILLION }), 400), null);
});

void test("budget Sankey: label helpers wrap whole words and keep order", () => {
  assert.deepEqual(wrapWords("Spese in conto capitale", 14), ["Spese in conto", "capitale"]);
  assert.deepEqual(wrapWords("", 10), []);
  const tops = spreadLabels([50, 52, 54], [32, 32, 32], 0, 400);
  assert.ok(must(tops[1], "1") >= must(tops[0], "0") + 32 && must(tops[2], "2") >= must(tops[1], "1") + 32);
  const squeezed = spreadLabels([390, 395], [32, 32], 0, 400);
  assert.ok(must(squeezed[1], "last") + 32 <= 400);
});
