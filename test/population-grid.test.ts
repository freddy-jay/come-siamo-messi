import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import { MAP_PAGES, readIncomeMap, readPopulationGrid, withMap } from "../scripts/build-map.ts";
import { ARCHIVE_URL, buildGrid, CSV_FILE, OFFICIAL_HOST, parseItalianSquares, syncPopulationGrid, validateGrid } from "../scripts/sync-population-grid.ts";
import { translator } from "../src/site/leads.ts";
import { blueText, cityPeaks, tenthsFrom, tenthsThreshold, touchedText } from "../src/site/map-model.ts";
import { densityTexts, emptyTexts, incomeByDensity } from "../src/site/map-steps.ts";
import { decodeGrid, fitView, OUTSIDE, paintRelief, projectColumn, reliefPalette, type ReliefPaint } from "../src/site/population-relief.ts";

const t = translator({});
const data = readPopulationGrid();
const grid = decodeGrid(data);

const HEADER = "GRD_ID,T,LAND_SURFACE,CNTR_ID";
const square = (north: number, east: number, residents: number, country = "IT", land = 1): string =>
  `CRS3035RES1000mN${String(north)}000E${String(east)}000,${String(residents)},${String(land)},${country}`;
const CSV = Buffer.from(
  [
    HEADER,
    square(2001, 4000, 90),
    square(2001, 4002, 0, "IT", 0.5),
    square(2000, 4001, 10),
    square(2002, 4001, 7, "CH-IT"),
    square(2003, 4001, 500, "FR"),
    "IT_unallocated,3,1.0,IT",
    ""
  ].join("\n")
);

// Un archivio ZIP con la sola voce del CSV, come lo legge lo script: intestazione locale, dati, indice.
function archive(): Buffer {
  const name = Buffer.from(CSV_FILE);
  const packed = deflateRawSync(CSV);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(name.length, 26);
  const index = Buffer.alloc(46);
  index.writeUInt32LE(0x02014b50, 0);
  index.writeUInt16LE(8, 10);
  index.writeUInt32LE(packed.length, 20);
  index.writeUInt16LE(name.length, 28);
  return Buffer.concat([local, name, packed, index, name]);
}

void test("population-grid.json: i totali tornano con le righe e con il censimento", () => {
  validateGrid(data);
  assert.ok(OFFICIAL_HOST.test(new URL(data.source.url).hostname));
  // Con i residenti non collocati e una parte di quelli di confine si arriva ai 59.030.133 di ISTAT.
  const least = data.totals.residents + data.totals.unallocated;
  assert.ok(least < 59_030_133 && least + data.totals.border.residents > 59_030_133, String(least));
  const values = [...grid.cells].filter(value => value !== OUTSIDE);
  assert.equal(values.length, data.totals.squares);
  assert.equal(values.filter(value => value === 0).length, data.empty.squares);
  // Le quote, rifatte dai quadrati: chi sta sopra la soglia basta, chi sta sopra di un abitante no.
  for (const { share, threshold } of data.shares) {
    const above = (least: number): number => values.reduce((sum, value) => (value >= least ? sum + value : sum), 0);
    assert.ok(above(threshold) >= share * data.totals.residents && above(threshold + 1) < share * data.totals.residents, String(share));
  }
});

void test("sync-population-grid: tiene i soli quadrati italiani e conta a parte il resto", () => {
  const parsed = parseItalianSquares(CSV);
  assert.equal(parsed.squares.length, 3);
  assert.equal(parsed.unallocated, 3);
  assert.deepEqual(parsed.border, { squares: 1, residents: 7 });
  const built = buildGrid(parsed, "2026-12-21T00:00:00.000Z");
  assert.deepEqual(built.rows, [
    [90, -1, 0],
    [-1, 10]
  ]);
  assert.deepEqual(built.totals, { squares: 3, land: 2.5, residents: 100, unallocated: 3, border: { squares: 1, residents: 7 } });
  assert.deepEqual(built.shares[0], { share: 0.1, squares: 1, land: 1, threshold: 90 });
  assert.throws(() => parseItalianSquares(Buffer.from(`${HEADER}\n${square(1, 1, -8888)}\n`)), /non pubblicati/);
});

void test("sync-population-grid: scarica due tratti dell'archivio ufficiale e si ferma se arriva intero", async () => {
  assert.ok(!OFFICIAL_HOST.test("gisco-services.ec.europa.eu.example.com"));
  const output = join(await mkdtemp(join(tmpdir(), "grid-")), "population-grid.json");
  const zip = archive();
  const ranges: string[] = [];
  const answer =
    (status: number): typeof fetch =>
    (input, init) => {
      assert.equal(input instanceof URL ? input.href : input, ARCHIVE_URL);
      const range = new Headers(init?.headers).get("range") ?? "";
      ranges.push(range);
      const [from = "", to = ""] = range.replace("bytes=", "").split("-");
      const part = from === "" ? zip.subarray(-Number(to)) : zip.subarray(Number(from), Number(to) + 1);
      return Promise.resolve(new Response(new Uint8Array(part), { status }));
    };
  await assert.rejects(syncPopulationGrid({ output, fetchImpl: answer(200) }), /non manda un tratto/);
  await assert.rejects(readFile(output), "con l'errore nessun file viene scritto");
  ranges.length = 0;
  assert.equal((await syncPopulationGrid({ output, fetchImpl: answer(206) })).totals.residents, 100);
  assert.equal(ranges.length, 2);
});

void test("rilievo: altezza in proporzione, uguale ovunque, e le colonne davanti coprono quelle dietro", () => {
  const view = fitView(grid, 30, 500, 500);
  const height = (column: number, line: number, residents: number): number =>
    projectColumn(view, column, line, 0).y - projectColumn(view, column, line, residents).y;
  assert.ok(Math.abs(height(10, 10, 20_000) - 2 * height(900, 1200, 10_000)) < 1e-9);
  const small = decodeGrid({ width: 1, height: 3, origin: { east: 0, north: 2 }, rows: [[100], [0], [100]] });
  const palette = reliefPalette({ card: "#ffffff", line: "#cccccc", rest: "#888888", pick: "#0000ff", touched: "#000000" });
  const paint: ReliefPaint = { palette, threshold: 50, touched: null };
  const owners = new Int32Array(200 * 200);
  const pixels = new Uint32Array(200 * 200);
  const near = fitView(small, 0, 200, 200);
  paintRelief(small, near, paint, pixels, owners);
  // Alla base della colonna più lontana si vede quella davanti; girata di mezzo giro la vicina è l'altra.
  const middle = projectColumn(near, 0, 0, 0);
  assert.equal(owners[Math.round(middle.y) * 200 + Math.round(middle.x)], 2);
  const turned = fitView(small, 180, 200, 200);
  paintRelief(small, turned, paint, pixels, owners);
  const behind = projectColumn(turned, 0, 2, 0);
  assert.equal(owners[Math.round(behind.y) * 200 + Math.round(behind.x)], 0);
});

void test("rilievo: in ogni verso l'Italia sta tutta nel riquadro", () => {
  for (let turn = -180; turn <= 180; turn += 45) {
    const view = fitView(grid, turn, 300, 300);
    for (const index of grid.edges) {
      const column = index % grid.width;
      const { x, y } = projectColumn(view, column, (index - column) / grid.width, grid.cells[index] ?? 0);
      assert.ok(x >= 0 && x <= 300 && y >= 0 && y <= 300, `${String(turn)}°`);
    }
  }
});

void test("mappa: ogni passo del cursore ha la sua quota, e con tutti gli abitanti resta grigio il territorio disabitato", () => {
  const land = data.shares.map(row => row.land);
  assert.deepEqual(
    data.shares.map(row => Math.round(row.share * 10)),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  );
  assert.deepEqual(
    [...land].sort((a, b) => a - b),
    land
  );
  assert.ok(Math.abs((land.at(-1) ?? 0) + data.empty.land - data.totals.land) < 0.2);
  assert.equal(tenthsThreshold(data, 10), 1);
  assert.equal(blueText(t, "it-IT", data, 5), "5 abitanti su 10 vivono nel blu: 1,8% del territorio. Gli altri 5 vivono nel grigio.");
  assert.equal(blueText(t, "it-IT", data, 9), "9 abitanti su 10 vivono nel blu: 12,1% del territorio. L’altro vive nel grigio.");
  assert.match(blueText(t, "it-IT", data, 10), /^Tutti .*56,7%/);
  assert.deepEqual([null, "", "0", "11", "2.5", "nineTenths", "9"].map(tenthsFrom), [5, 5, 5, 5, 5, 5, 9]);
});

void test("mappa: il quadrato più abitato d'Italia è di una città elencata, e il tocco lo dice", () => {
  const [top] = cityPeaks(grid);
  assert.ok(top);
  assert.equal(top.residents, grid.highest);
  assert.equal(touchedText(t, "it-IT", grid, top.line * grid.width + top.column), "In questo chilometro quadrato vicino a Roma: 33.265 abitanti.");
});

void test("mappa-italia.html: nomi, misura e città sono quelli dello snapshot (npm run build:leads)", () => {
  for (const page of MAP_PAGES) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.equal(withMap(html, page.startsWith("en/") ? "en" : "it", grid, readIncomeMap()), html, page);
  }
});

void test("mappa: la parte vuota e quella abitata fanno tutto il territorio", () => {
  assert.equal(emptyTexts(t, "it-IT", data)["map-empty-value"], "43,3%");
});

void test("mappa: i gruppi per densità lasciano fuori pochi comuni e il reddito sale a ogni gruppo", () => {
  const income = readIncomeMap();
  const classes = incomeByDensity(grid, income);
  // Fuori restano pochi comuni, quelli dove i quadrati contano meno residenti dei contribuenti.
  const left = income.comuni.length - classes.reduce((sum, row) => sum + row.comuni, 0);
  assert.ok(left >= 8 && left < income.comuni.length * 0.05, String(left));
  classes.forEach((row, index) => {
    assert.equal(row.from, classes[index - 1]?.to ?? null);
    assert.ok(row.comuni > 50 && row.income > (classes[index - 1]?.income ?? 0));
  });
  assert.match(densityTexts(t, "it-IT", grid, income)["map-density-income-label"] ?? "", /^Sì\. /);
  const [first, ...others] = income.comuni;
  assert.ok(first);
  const flat = { ...income, comuni: [first, ...others].map((comune): typeof first => [comune[0], comune[1], comune[2], 20_000, comune[4], comune[5]]) };
  assert.throws(() => densityTexts(t, "it-IT", grid, flat), /va riscritta/);
});
