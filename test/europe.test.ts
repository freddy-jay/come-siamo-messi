import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { officialEurostatUrl, decodeDataset, fetchOfficialJson, buildSnapshot, validateSnapshot, SOURCE_DATASETS } from "../scripts/sync-europe.ts";
import { COUNTRIES, observation, availableYears, historyYears, ranking, featuredCountries } from "../src/site/europe-model.ts";

test("featured ranking shows five countries, preserving Italy's actual position", () => {
  const rows = ["FR", "DE", "EL", "BE", "AT", "IT", "ES"].map((geo, i) => ({ geo, rank: i + 1 }));
  assert.deepEqual(
    featuredCountries(rows).map(row => row.geo),
    ["FR", "DE", "EL", "BE", "IT"]
  );
  assert.equal(featuredCountries(rows).at(-1).rank, 6);
  assert.deepEqual(
    featuredCountries([rows[5], ...rows.slice(0, 5)]).map(row => row.geo),
    ["IT", "FR", "DE", "EL", "BE"]
  );
  assert.deepEqual(featuredCountries(rows.slice(0, 2)), rows.slice(0, 2));
});

test("pensions use average population and cannot be expressed as public spending share", () => {
  const snapshot = {
    series: {
      pensions: { MIO_EUR: { IT: { 2023: { value: 10, flag: "p" } } } },
      populationAverage: { NR: { IT: { 2023: { value: 100, flag: "" } } } }
    }
  };
  assert.deepEqual(observation(snapshot, "pensions", "perCapita", "IT", 2023), { value: 100000, flag: "p" });
  assert.equal(observation(snapshot, "pensions", "spending", "IT", 2023).value, null);
  assert.ok(SOURCE_DATASETS.some(source => source.code === "spr_exp_pens" && source.filters.spdepb === "TOTAL" && source.filters.spdepm === "TOTAL"));
});

const api = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10dd_edpt1";
function fixture() {
  const categories = { time: ["2023", "2024"], geo: ["IT", "FR"], unit: ["PC_GDP"], na_item: ["GD"], sector: ["S13"], freq: ["A"] };
  return {
    id: Object.keys(categories),
    size: [2, 2, 1, 1, 1, 1],
    dimension: Object.fromEntries(
      Object.entries(categories).map(([id, codes]) => [id, { category: { index: Object.fromEntries(codes.map((code, i) => [code, i])) } }])
    ),
    value: { 0: 135, 1: 110, 2: null, 3: 0 },
    status: { 0: "p", 2: "c" },
    extension: { id: "GOV_10DD_EDPT1" }
  };
}
const spec = { code: "gov_10dd_edpt1", filters: { freq: "A", unit: "PC_GDP", sector: "S13", na_item: "GD" } };

test("decodes observations independently of dimension order, retaining null flags and real zeros", () => {
  assert.deepEqual(decodeDataset(fixture(), spec), [
    { metric: "debt", geo: "IT", year: 2023, value: 135, flag: "p" },
    { metric: "debt", geo: "FR", year: 2023, value: 110, flag: "" },
    { metric: "debt", geo: "IT", year: 2024, value: null, flag: "c" },
    { metric: "debt", geo: "FR", year: 2024, value: 0, flag: "" }
  ]);
});

test("rejects unexpected units, sectors, dataset identities and malformed dimensions", () => {
  for (const mutate of [
    d => {
      d.dimension.unit.category.index = { MIO_EUR: 0 };
    },
    d => {
      d.extension.id = "OTHER";
    },
    d => {
      d.size[0] = 3;
    },
    d => {
      d.dimension.geo.category.index.FR = 0;
    },
    d => {
      d.value[0] = "135";
    },
    d => {
      d.value[9] = 12;
    }
  ]) {
    const d = fixture();
    mutate(d);
    assert.throws(() => decodeDataset(d, spec));
  }
});

test("accepts only the exact official HTTPS API, with no credentials or misleading domains", () => {
  assert.equal(officialEurostatUrl(api).href, api);
  for (const url of [
    api.replace("https:", "http:"),
    api.replace("ec.europa.eu", "ec.europa.eu.evil.test"),
    api.replace("ec.europa.eu", "evil.ec.europa.eu"),
    api.replace("https://", "https://user@"),
    api.replace("ec.europa.eu", "ec.europa.eu:8080"),
    "https://ec.europa.eu/other/path"
  ])
    assert.throws(() => officialEurostatUrl(url));
});

test("rejects foreign redirects before following them and fails on HTTP errors", async () => {
  await assert.rejects(
    fetchOfficialJson(api, async () => new Response(null, { status: 302, headers: { location: "https://evil.test/data" } })),
    /official|ufficial/i
  );
  await assert.rejects(
    fetchOfficialJson(api, async () => new Response("error", { status: 500 })),
    /500/
  );
  await assert.rejects(
    fetchOfficialJson(api, async () => new Response(null, { status: 302, headers: { location: api } })),
    /redirect/i
  );
  assert.deepEqual(await fetchOfficialJson(api, async () => Response.json({ value: 123 })), { value: 123 });
});

function snapshotFixture() {
  const snapshot = { series: {} };
  for (const metric of ["debt", "GF07", "TOTAL", "populationAverage", "populationJanuary"]) snapshot.series[metric] = {};
  const put = (metric, unit, geo, year, value, flag = "") => {
    snapshot.series[metric][unit] ??= {};
    snapshot.series[metric][unit][geo] ??= {};
    snapshot.series[metric][unit][geo][year] = { value, flag };
  };
  return { snapshot, put };
}

test("uses official expenditure share and never substitutes GDP share for it", () => {
  const { snapshot, put } = snapshotFixture();
  put("GF07", "PC_GDP", "IT", 2024, 6.6);
  put("GF07", "PC_TOT", "IT", 2024, 13.2, "p");
  assert.deepEqual(observation(snapshot, "GF07", "spending", "IT", 2024), { value: 13.2, flag: "p" });
  assert.equal(observation(snapshot, "GF07", "spending", "FR", 2024).value, null);
  assert.equal(observation(snapshot, "debt", "spending", "IT", 2024).value, null);
  assert.equal(observation(snapshot, "TOTAL", "spending", "IT", 2024).value, null);
});

test("common years exclude missing peers and history preserves intervening gaps", () => {
  const { snapshot, put } = snapshotFixture();
  for (const geo of ["IT", "FR", "EU27_2020"]) {
    put("debt", "PC_GDP", geo, 2022, 100);
    put("debt", "PC_GDP", geo, 2024, 101);
  }
  put("debt", "PC_GDP", "IT", 2025, 102);
  assert.deepEqual(availableYears(snapshot, "debt", "gdp", ["IT", "FR", "EU27_2020"]), [2022, 2024]);
  assert.deepEqual(historyYears(snapshot, "debt", "gdp", ["IT", "FR"]), [2022, 2023, 2024, 2025]);
  assert.deepEqual(availableYears(snapshot, "debt", "gdp", ["IT", "DE"]), []);
});

test("per capita scales millions and uses matching geography and population reference date", () => {
  const { snapshot, put } = snapshotFixture();
  put("GF07", "MIO_EUR", "IT", 2024, 200, "p");
  put("debt", "MIO_EUR", "IT", 2024, 600, "p");
  put("populationAverage", "NR", "IT", 2024, 100000, "b");
  put("populationJanuary", "NR", "IT", 2024, 200000);
  put("populationJanuary", "NR", "IT", 2025, 120000, "e");
  assert.deepEqual(observation(snapshot, "GF07", "perCapita", "IT", 2024), { value: 2000, flag: "bp" });
  assert.deepEqual(observation(snapshot, "debt", "perCapita", "IT", 2024), { value: 5000, flag: "ep" });
  assert.equal(observation(snapshot, "debt", "perCapita", "EA21", 2024).value, null);
  put("populationJanuary", "NR", "IT", 2025, 0);
  assert.equal(observation(snapshot, "debt", "perCapita", "IT", 2024).value, null);
});

test("ranks reporting countries only, gives tied competition ranks and excludes aggregates", () => {
  const { snapshot, put } = snapshotFixture();
  for (const [geo, val] of [
    ["IT", 100],
    ["FR", 100],
    ["DE", 60],
    ["EU27_2020", 500],
    ["EA21", 400]
  ])
    put("debt", "PC_GDP", geo, 2024, val);
  const result = ranking(snapshot, "debt", "gdp", 2024);
  assert.deepEqual(
    result.rows.map(r => [r.geo, r.rank, r.tied]),
    [
      ["FR", 1, true],
      ["IT", 1, true],
      ["DE", 3, false]
    ]
  );
  assert.equal(result.missing.length, 24);
  assert.ok(result.missing.includes("ES"));
  assert.equal(COUNTRIES.length, 27);
});

test("the committed snapshot has official provenance and usable coverage for every metric", async () => {
  const snapshot = JSON.parse(await readFile(new URL("../public/data/europe.json", import.meta.url), "utf8"));
  validateSnapshot(snapshot);
  assert.ok(availableYears(snapshot, "debt", "gdp", ["IT", "FR", "DE", "ES", "EU27_2020"]).length > 10);
  for (const metric of ["TOTAL", ...Array.from({ length: 10 }, (_, i) => `GF${String(i + 1).padStart(2, "0")}`)])
    assert.ok(availableYears(snapshot, metric, "gdp", ["IT", "FR", "DE", "ES", "EU27_2020"]).length > 10);
  const bad = structuredClone(snapshot);
  bad.source.datasets[0].apiUrl = "https://evil.test/data";
  assert.throws(() => validateSnapshot(bad));
  const missingAggregate = structuredClone(snapshot);
  delete missingAggregate.geographies.EA21;
  assert.throws(() => validateSnapshot(missingAggregate));
  assert.equal(snapshot.source.datasets.length, SOURCE_DATASETS.length);
});
