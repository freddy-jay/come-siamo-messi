import assert from "node:assert/strict";
import test from "node:test";
import { readIncomeMap, readPopulationGrid } from "../scripts/build-map.ts";
import { fromUtm32, toEurope } from "../scripts/comune-borders.ts";
import { BORDERS_HOST, INCOME_HOST, parseDeclarations } from "../scripts/sync-income-map.ts";
import { findComuni, incomeRegionRows, incomeRegions, moneyGrid, moneyTexts, moneyThreshold, touchedMoneyText } from "../src/site/income-map.ts";
import { incomeCities } from "../src/site/map-steps.ts";
import { translator } from "../src/site/leads.ts";
import { numberFormat } from "../src/site/text.ts";
import { decodeGrid } from "../src/site/population-relief.ts";

const data = readIncomeMap();
const base = decodeGrid(readPopulationGrid());
const t = translator({});

void test("income-map.json: host ufficiali, medie nazionali uguali alla somma dei comuni", () => {
  assert.match(new URL(data.source.url).hostname, INCOME_HOST);
  assert.match(new URL(data.source.bordersUrl).hostname, BORDERS_HOST);
  assert.ok(!INCOME_HOST.test("www1.finanze.gov.it.example.com"));
  const taxpayers = data.comuni.reduce((sum, comune) => sum + comune[2], 0);
  const total = data.comuni.reduce((sum, comune) => sum + comune[2] * comune[3], 0);
  assert.ok(Math.abs(total / taxpayers - data.italy.income) < 5);
  const employees = data.comuni.reduce((sum, comune) => sum + comune[4], 0);
  const salaries = data.comuni.reduce((sum, comune) => sum + comune[4] * comune[5], 0);
  assert.ok(Math.abs(salaries / employees - data.italy.salary) < 5);
});

void test("income-map.json: le righe coprono tutti i quadrati italiani, e ogni comune ha almeno un quadrato", () => {
  const seen = new Set<number>();
  data.rows.forEach((runs, line) => {
    let squares = 0;
    runs.forEach((value, at) => {
      if (at % 2 === 1) squares += value;
      else seen.add(value);
    });
    const italian = base.cells.subarray(line * base.width, (line + 1) * base.width).reduce((sum, value) => (value >= 0 ? sum + 1 : sum), 0);
    assert.equal(squares, italian, `riga ${String(line)}`);
  });
  seen.delete(-1);
  assert.equal(seen.size + data.hidden, data.comuni.length);
});

void test("comuni: ogni città cade nel proprio comune sulla griglia", () => {
  const grid = moneyGrid(base, data, "income");
  const at = (east: number, north: number): string => data.comuni[grid.blocks?.[(base.north - north) * base.width + east - base.east] ?? -1]?.[0] ?? "";
  assert.equal(at(4528, 2091), "Roma");
  assert.equal(at(4258, 2484), "Milano");
  assert.equal(at(4618, 1677), "Palermo");
  assert.equal(grid.cells[(base.north - 2091) * base.width + 4528 - base.east], data.comuni.find(comune => comune[0] === "Roma")?.[3]);
});

void test("comuni: in blu sono tanti quanti ne dice la frase", () => {
  for (const measure of ["income", "salary"] as const) {
    const least = moneyThreshold(data, measure);
    const above = data.comuni.filter(comune => (measure === "income" ? comune[3] : comune[5]) >= least).length;
    assert.ok(moneyTexts(t, "it-IT", data, measure)["map-lead"]?.includes(`Lo superano ${numberFormat("it-IT", {}).format(above)} comuni`), measure);
  }
  const milan = data.comuni.findIndex(comune => comune[0] === "Milano");
  assert.match(touchedMoneyText(t, "it-IT", data, "income", milan), /^Milano \(MI\): [\d.]+\u00a0€ di reddito medio, su [\d.]+ contribuenti\.$/);
  assert.equal(incomeCities(data).length, 10);
});

void test("confini: dalle coordinate ISTAT alla griglia europea", () => {
  // L'esempio di EPSG per la 3035: 50° N, 5° E.
  const [east, north] = toEurope([(50 * Math.PI) / 180, (5 * Math.PI) / 180]);
  assert.ok(Math.abs(east - 3_962_799.45) < 0.1 && Math.abs(north - 2_999_718.85) < 0.1);
  // Il meridiano centrale del fuso 32 è 9° E: lì l'est vale 500.000.
  assert.ok(Math.abs(fromUtm32(500_000, 5_000_000)[1] - (9 * Math.PI) / 180) < 1e-9);
});

void test("sync-income-map: un file di forma diversa ferma la lettura", () => {
  assert.throws(() => parseDeclarations("Anno;Comune\n2024;Roma\n"));
});

void test("mappa: ogni provincia ha la sua regione, le regioni fanno la media italiana e il comune trovato entra fra loro", () => {
  const regions = incomeRegions(data);
  assert.equal(regions.length, 20);
  const highest = Math.max(...regions.map(region => region.income));
  const lowest = Math.min(...regions.map(region => region.income));
  assert.ok(lowest < data.italy.income && data.italy.income < highest);
  const [found] = findComuni(data, "forli");
  assert.equal(found?.name, "Forlì (FC)");
  assert.equal(findComuni(data, "").length, 0);
  assert.equal(findComuni(data, "san")[0]?.name, "Sanremo (IM)", "prima i comuni con più contribuenti");
  assert.equal(findComuni(data, "samo")[0]?.name, "Samo (RC)", "il nome esatto prima di tutti");
  assert.equal(incomeRegionRows("it-IT", data, found.comune).match(/<li /g)?.length, 21);
});

void test("mappa: le dieci città delle classifiche sono i dieci comuni con più residenti nei quadrati del censimento", () => {
  const owners = moneyGrid(base, data, "income").blocks ?? new Int32Array();
  const residents = new Map<number, number>();
  owners.forEach((owner, index) => {
    if (owner >= 0) residents.set(owner, (residents.get(owner) ?? 0) + Math.max(0, base.cells[index] ?? 0));
  });
  const biggest = [...residents].sort((a, b) => b[1] - a[1]).slice(0, 10);
  assert.deepEqual(new Set(incomeCities(data).map(city => city.name)), new Set(biggest.map(([owner]) => data.comuni[owner]?.[0])));
});
