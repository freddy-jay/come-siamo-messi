import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { locateIncome, countBounds, compareIncome, nationalBounds, nationalComparison, compactShare } from "../src/site/income-model.ts";
import { parseIncomeCsv, parseAgeTotals, validateIncomeSnapshot, officialFinanceUrl, SOURCES } from "../scripts/sync-income.ts";
import { isIncomeSnapshot, type IncomeSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";

const bands = [
  { lower: null, upper: -1000 },
  { lower: -1000, upper: 0 },
  { lower: 0, upper: 0 },
  { lower: 0, upper: 1000 },
  { lower: 1000, upper: 2000 },
  { lower: 2000, upper: null }
] as const;
const group = { total: 100, counts: [0, 2, 8, 40, 30, 20] } as const;

async function readIncomeSnapshot(): Promise<IncomeSnapshot> {
  const path = "public/data/income.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  validateIncomeSnapshot(parsed);
  if (!isIncomeSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot income.json non nella forma attesa");
  return parsed;
}

void test("compact percentages distinguish zero, small shares and unpublished ranges", () => {
  assert.equal(compactShare([0, 0], 1000), "0");
  assert.equal(compactShare([1, 1], 1000), "<1");
  assert.equal(compactShare([995, 995], 1000), ">99");
  assert.equal(compactShare([1000, 1000], 1000), "100");
  assert.equal(compactShare([225, 225], 1000), "23");
  assert.equal(compactShare([0, 7], 10000), "<1*");
  assert.equal(compactShare([26, 27], 1000), "3*");
  assert.equal(compactShare([0, 50], 100), "*");
});

void test("income classes cover losses, zero, boundaries and open upper tail", () => {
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

void test("position uses the full income class, never an interpolated percentile", () => {
  const result = compareIncome(bands, group, 1500);
  assert.deepEqual(result.below, [50, 80]);
  assert.deepEqual(result.above, [20, 50]);
  assert.deepEqual(result.sameBand, [30, 30]);
  assert.deepEqual(compareIncome(bands, group, 0).below, [2, 2]);
  assert.deepEqual(compareIncome(bands, group, 0).above, [90, 90]);
});

void test("at an included upper boundary nobody in the same band earns more", () => {
  assert.deepEqual(compareIncome(bands, group, 2000).above, [20, 20]);
  assert.deepEqual(compareIncome(bands, group, 1000).above, [50, 50]);
  assert.deepEqual(compareIncome(bands, group, -1000).below, [0, 0]);
});

void test("unpublished cells are not zero and their residual is never counted twice", () => {
  const suppressed = { total: 100, counts: [0, 2, 8, null, null, 20] };
  assert.deepEqual(countBounds(suppressed, [3]), [0, 70]);
  assert.deepEqual(countBounds(suppressed, [3, 4]), [70, 70]);
  assert.deepEqual(countBounds(suppressed, [0, 1, 2]), [10, 10]);
  assert.deepEqual(compareIncome(bands, suppressed, 1500).below, [10, 80]);
});

void test("CSV reads Italian integers and preserves suppressed cells", () => {
  const rows = parseIncomeCsv(
    '"Classi di reddito complessivo in euro";"Classi di eta\'";"Numero contribuenti"\r\nda 0 a 1.000;15 - 24;1.234\r\nda 1.000 a 1.500;15 - 24;\r\n'
  );
  assert.equal(must(rows[0], "rows[0]").count, 1234);
  assert.equal(must(rows[1], "rows[1]").count, null);
  assert.throws(() => parseIncomeCsv("wrong;columns\na;b"), /schema/i);
  assert.throws(() => parseIncomeCsv('"Classi di reddito complessivo in euro";"Classi di eta\'";"Numero contribuenti"\na;b;bad'), /numero/i);
  const totals = parseAgeTotals("metadata\nClassi di eta';Codice;Numero contribuenti - Frequenza;\n15 - 24;15 - 24;2.165.187;\nTOTALE;0;42.837.963;\n");
  assert.equal(totals["15 - 24"], 2165187);
});

void test("official snapshot reconciles age totals and preserves data coverage", async () => {
  const data = await readIncomeSnapshot();
  assert.equal(data.total, 42837963);
  assert.equal(data.bands.length, 34);
  assert.equal(data.groups.length, 5);
  assert.equal(
    data.groups.reduce((n, g) => n + g.total, 0),
    data.total
  );
  assert.equal(data.groups.flatMap(g => g.counts).filter(c => c === null).length, 10);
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
  for (const amount of [-1e6, -1000, 0, 500, 30000, 35000, 100000, 300000, 1e9]) {
    const result = nationalComparison(data, amount);
    for (const [low, high] of [result.below, result.above, result.sameBand]) assert.ok(0 <= low && low <= high && high <= data.total);
  }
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
