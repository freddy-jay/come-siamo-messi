import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  officialEurostatUrl,
  decodeDataset,
  fetchOfficialJson,
  validateSnapshot,
  validateDebtSnapshot,
  debtSlice,
  SOURCE_DATASETS
} from "../scripts/sync-europe.ts";
import { COUNTRIES, FUNCTIONS, observation, availableYears, historyYears, ranking, featuredCountries, fixedCountryColors } from "../src/site/europe-model.ts";
import { must } from "../src/site/errors.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { isEuropeDebtSnapshot, isEuropeWireSnapshot, type EuropeSnapshot, type EuropeMetric, type EuropeUnit } from "../src/site/types.ts";
import { decodeEuropeSnapshot, encodeEuropeSnapshot } from "../src/site/europe-wire.ts";
import { EN } from "../src/site/i18n/en.ts";
import { readSiteModule } from "../scripts/site-modules.ts";
import { escapeRegExp } from "./regexp-helpers.ts";

void test("featured ranking shows five countries, preserving Italy's actual position", () => {
  const rows = ["FR", "DE", "EL", "BE", "AT", "IT", "ES"].map((geo, i) => ({ geo, rank: i + 1 }));
  assert.deepEqual(
    featuredCountries(rows).map(row => row.geo),
    ["FR", "DE", "EL", "BE", "IT"]
  );
  assert.equal(must(featuredCountries(rows).at(-1), "featuredCountries(rows).at(-1)").rank, 6);
  assert.deepEqual(
    featuredCountries([must(rows[5], "rows[5]"), ...rows.slice(0, 5)]).map(row => row.geo),
    ["IT", "FR", "DE", "EL", "BE"]
  );
  assert.deepEqual(featuredCountries(rows.slice(0, 2)), rows.slice(0, 2));
});

// Il confronto europeo dentro /debito-pubblico (nato su /europa, che chiedeva «E rispetto ai francesi?
// Ai tedeschi?»): Francia e Germania stanno sempre nella classifica breve, accanto all'Italia, anche quando sono lontane dalla cima (il debito: la
// Germania è undicesima). Le altre righe restano i primi della classifica, nell'ordine vero.
void test("la classifica breve tiene sempre l'Italia, la Francia e la Germania", () => {
  const debt = ["EL", "IT", "FR", "BE", "ES", "PT", "FI", "AT", "HU", "SI", "DE", "SK"].map((geo, i) => ({ geo, rank: i + 1 }));
  assert.deepEqual(
    featuredCountries(debt).map(row => row.geo),
    ["EL", "IT", "FR", "BE", "DE"]
  );
  const far = ["LU", "IE", "NL", "BE", "AT", "ES", "PL", "FR", "DE", "IT"].map((geo, i) => ({ geo, rank: i + 1 }));
  assert.deepEqual(
    featuredCountries(far).map(row => row.geo),
    ["LU", "IE", "FR", "DE", "IT"],
    "i tre paesi della domanda più i primi due della classifica"
  );
});

void test("uno snapshot senza serie dà dato mancante, non un'eccezione", () => {
  // Il file arriva da JSON: se `series` manca, il modello risponde "dato mancante" invece di
  // far cadere la pagina.
  assert.deepEqual(observation({}, "debt", "gdp", "IT", 2024), { value: null, flag: "" });
  assert.deepEqual(observation({}, "debt", "perCapita", "IT", 2024), { value: null, flag: "" });
  assert.deepEqual(historyYears({}, "debt", "gdp", ["IT"]), []);
  assert.deepEqual(ranking({}, "debt", "gdp", 2024).rows, []);
});

void test("pensions use average population and cannot be expressed as public spending share", () => {
  const snapshot: EuropeSnapshot = {
    source: { label: "test", retrievedAt: "2024-01-01T00:00:00.000Z", datasets: [] },
    geographies: {},
    series: {
      pensions: { MIO_EUR: { IT: { 2023: { value: 10, flag: "p" } } } },
      populationAverage: { NR: { IT: { 2023: { value: 100, flag: "" } } } }
    }
  };
  assert.deepEqual(observation(snapshot, "pensions", "perCapita", "IT", 2023), { value: 100000, flag: "p" });
  assert.equal(observation(snapshot, "pensions", "spending", "IT", 2023).value, null);
  assert.ok(SOURCE_DATASETS.some(source => source.code === "spr_exp_pens" && source.filters["spdepb"] === "TOTAL" && source.filters["spdepm"] === "TOTAL"));
});

const api = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/gov_10dd_edpt1";

// Forma minima di una risposta Eurostat SDMX-JSON, così com'è costruita da fixture() e
// mutata dal test dei rifiuti: le sei dimensioni sono quelle del dataset del debito.
interface EurostatFixtureDimension {
  category: { index: Record<string, number> };
}
interface EurostatFixtureDimensions {
  time: EurostatFixtureDimension;
  geo: EurostatFixtureDimension;
  unit: EurostatFixtureDimension;
  na_item: EurostatFixtureDimension;
  sector: EurostatFixtureDimension;
  freq: EurostatFixtureDimension;
}
interface EurostatFixtureData {
  id: string[];
  size: number[];
  dimension: EurostatFixtureDimensions;
  value: Record<number, unknown>;
  status: Record<number, string>;
  extension: { id: string };
}

function categoryIndex(codes: readonly string[]): Record<string, number> {
  return Object.fromEntries(codes.map((code, i): [string, number] => [code, i]));
}

function fixture(): EurostatFixtureData {
  return {
    id: ["time", "geo", "unit", "na_item", "sector", "freq"],
    size: [2, 2, 1, 1, 1, 1],
    dimension: {
      time: { category: { index: categoryIndex(["2023", "2024"]) } },
      geo: { category: { index: categoryIndex(["IT", "FR"]) } },
      unit: { category: { index: categoryIndex(["PC_GDP"]) } },
      na_item: { category: { index: categoryIndex(["GD"]) } },
      sector: { category: { index: categoryIndex(["S13"]) } },
      freq: { category: { index: categoryIndex(["A"]) } }
    },
    value: { 0: 135, 1: 110, 2: null, 3: 0 },
    status: { 0: "p", 2: "c" },
    extension: { id: "GOV_10DD_EDPT1" }
  };
}
const spec = { id: "debt_PC_GDP", code: "gov_10dd_edpt1", filters: { freq: "A", unit: "PC_GDP", sector: "S13", na_item: "GD" } } as const;

void test("decodes observations independently of dimension order, retaining null flags and real zeros", () => {
  assert.deepEqual(decodeDataset(fixture(), spec), [
    { metric: "debt", geo: "IT", year: 2023, value: 135, flag: "p" },
    { metric: "debt", geo: "FR", year: 2023, value: 110, flag: "" },
    { metric: "debt", geo: "IT", year: 2024, value: null, flag: "c" },
    { metric: "debt", geo: "FR", year: 2024, value: 0, flag: "" }
  ]);
});

void test("rejects unexpected units, sectors, dataset identities and malformed dimensions", () => {
  const mutations: readonly ((data: EurostatFixtureData) => void)[] = [
    data => {
      data.dimension.unit.category.index = { MIO_EUR: 0 };
    },
    data => {
      data.extension.id = "OTHER";
    },
    data => {
      data.size[0] = 3;
    },
    data => {
      data.dimension.geo.category.index["FR"] = 0;
    },
    data => {
      data.value[0] = "135";
    },
    data => {
      data.value[9] = 12;
    }
  ];
  for (const mutate of mutations) {
    const data = fixture();
    mutate(data);
    assert.throws(() => decodeDataset(data, spec));
  }
});

void test("accepts only the exact official HTTPS API, with no credentials or misleading domains", () => {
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

void test("rejects foreign redirects before following them and fails on HTTP errors", async () => {
  await assert.rejects(
    fetchOfficialJson(api, () => Promise.resolve(new Response(null, { status: 302, headers: { location: "https://evil.test/data" } }))),
    /official|ufficial/i
  );
  await assert.rejects(
    fetchOfficialJson(api, () => Promise.resolve(new Response("error", { status: 500 }))),
    /500/
  );
  await assert.rejects(
    fetchOfficialJson(api, () => Promise.resolve(new Response(null, { status: 302, headers: { location: api } }))),
    /redirect/i
  );
  assert.deepEqual(await fetchOfficialJson(api, () => Promise.resolve(Response.json({ value: 123 }))), { value: 123 });
});

interface EuropeMutableObservation {
  value: number;
  flag: string;
}
type EuropeMutableYearSeries = Record<string, EuropeMutableObservation>;
type EuropeMutableGeoSeries = Record<string, EuropeMutableYearSeries>;
type EuropeMutableUnitSeries = Partial<Record<EuropeUnit, EuropeMutableGeoSeries>>;
type EuropeMutableSeries = Partial<Record<EuropeMetric, EuropeMutableUnitSeries>>;

interface SnapshotFixture {
  readonly snapshot: EuropeSnapshot;
  readonly put: (metric: EuropeMetric, unit: EuropeUnit, geo: string, year: number, value: number, flag?: string) => void;
}

function snapshotFixture(): SnapshotFixture {
  const series: EuropeMutableSeries = {};
  const metrics: readonly EuropeMetric[] = ["debt", "GF07", "TOTAL", "populationAverage", "populationJanuary"];
  for (const metric of metrics) series[metric] = {};
  const put = (metric: EuropeMetric, unit: EuropeUnit, geo: string, year: number, value: number, flag = ""): void => {
    const metricSeries = (series[metric] ??= {});
    const unitSeries = (metricSeries[unit] ??= {});
    const geoSeries = (unitSeries[geo] ??= {});
    geoSeries[year] = { value, flag };
  };
  const snapshot: EuropeSnapshot = {
    source: { label: "test", retrievedAt: "2024-01-01T00:00:00.000Z", datasets: [] },
    geographies: {},
    series
  };
  return { snapshot, put };
}

void test("uses official expenditure share and never substitutes GDP share for it", () => {
  const { snapshot, put } = snapshotFixture();
  put("GF07", "PC_GDP", "IT", 2024, 6.6);
  put("GF07", "PC_TOT", "IT", 2024, 13.2, "p");
  assert.deepEqual(observation(snapshot, "GF07", "spending", "IT", 2024), { value: 13.2, flag: "p" });
  assert.equal(observation(snapshot, "GF07", "spending", "FR", 2024).value, null);
  assert.equal(observation(snapshot, "debt", "spending", "IT", 2024).value, null);
  assert.equal(observation(snapshot, "TOTAL", "spending", "IT", 2024).value, null);
});

void test("common years exclude missing peers and history preserves intervening gaps", () => {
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

void test("per capita scales millions and uses matching geography and population reference date", () => {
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

void test("ranks reporting countries only, gives tied competition ranks and excludes aggregates", () => {
  const { snapshot, put } = snapshotFixture();
  for (const [geo, val] of [
    ["IT", 100],
    ["FR", 100],
    ["DE", 60],
    ["EU27_2020", 500],
    ["EA21", 400]
  ] as const)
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

void test("the committed snapshot has official provenance and usable coverage for every metric", async () => {
  const path = "public/data/europe.json";
  const wire: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  // Il file viaggia compatto (europe-wire.ts): si legge come lo legge la pagina.
  if (!isEuropeWireSnapshot(wire)) throw new SnapshotShapeError(path, "Snapshot europe.json non nella forma attesa");
  const snapshot = decodeEuropeSnapshot(wire);
  validateSnapshot(snapshot);
  assert.ok(availableYears(snapshot, "debt", "gdp", ["IT", "FR", "DE", "ES", "EU27_2020"]).length > 10);
  for (const metric of FUNCTIONS) assert.ok(availableYears(snapshot, metric, "gdp", ["IT", "FR", "DE", "ES", "EU27_2020"]).length > 10);
  const bad: unknown = {
    ...snapshot,
    source: {
      ...snapshot.source,
      datasets: snapshot.source.datasets.map((dataset, index) => (index === 0 ? { ...dataset, apiUrl: "https://evil.test/data" } : dataset))
    }
  };
  assert.throws(() => {
    validateSnapshot(bad);
  });
  const missingAggregate: unknown = {
    ...snapshot,
    geographies: Object.fromEntries(Object.entries(snapshot.geographies).filter(([geo]) => geo !== "EA21"))
  };
  assert.throws(() => {
    validateSnapshot(missingAggregate);
  });
  assert.equal(snapshot.source.datasets.length, SOURCE_DATASETS.length);
});

// Il titolo della pagina è la domanda del menu, parola per parola, in italiano e in inglese, come su
// /pensioni: chi arriva dal menu ritrova la domanda che ha scelto. Un <br> è un a capo deciso dalla
// copia, non una parola.
const titleOf = (html: string): string | undefined =>
  /<h1[^>]*>([\s\S]*?)<\/h1>/
    .exec(html)?.[1]
    ?.replace(/<br\s*\/?>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

void test("il titolo di /europa è la domanda del menu, in italiano e in inglese", async () => {
  const question = "La spesa pubblica italiana è più alta che negli altri paesi UE?";
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  assert.match(nav, new RegExp(`href: "/europa",[\\s\\S]{0,120}question: t\`${escapeRegExp(question)}\``), "la domanda è quella di NAV_LINKS");
  assert.equal(titleOf(await readFile(new URL("../public/europa.html", import.meta.url), "utf8")), question);
  assert.equal(titleOf(await readFile(new URL("../public/en/europa.html", import.meta.url), "utf8")), EN[question]);
});

// Nella classifica l'Italia si riconosce dal pallino azzurro accanto al nome e dalla fascia della sua
// riga, non dal grassetto: nomi e posizioni hanno tutti lo stesso peso. Prima l'Italia era in 700 e
// gli altri paesi in 600, e il grassetto diceva "più importante" di uno dei ventisette.
void test("la classifica di /europa scrive tutti i paesi allo stesso peso", () => {
  const source = readSiteModule("europe.ts");
  const start = source.indexOf("rich: {");
  const blocks = source.slice(start, source.indexOf("axisTick", start));
  assert.ok(start > 0 && blocks.includes("name:") && blocks.includes("rank:"), "i blocchi dei nomi e delle posizioni della classifica");
  assert.doesNotMatch(blocks, /chartName\(theme, true\)|chartNumber\(theme, true\)/, "nessun blocco in grassetto per l'Italia");
  assert.match(blocks, /backgroundColor: theme\.italyBlue/, "il pallino dell'Italia");
  assert.match(source, /fill: theme\.rowItaly/, "la fascia della riga dell'Italia");
});

// La tinta segue il paese, non il posto in lista (D22): Germania, Francia, Spagna e Paesi Bassi
// hanno la loro, gli altri paesi la tinta neutra. Con la tavolozza assegnata in ordine la Grecia,
// prima nella classifica del debito, prendeva il viola della Germania.
void test("ogni paese del confronto ha la sua tinta fissa, gli altri la tinta neutra", () => {
  const fixed = { DE: "viola", FR: "mattone", ES: "ocra", NL: "smeraldo" };
  const colors = fixedCountryColors(["EL", "IT", "FR", "BE", "DE", "EU27_2020"], fixed, "grigio");
  assert.deepEqual(
    [...colors],
    [
      ["EL", "grigio"],
      ["FR", "mattone"],
      ["BE", "grigio"],
      ["DE", "viola"]
    ]
  );
  assert.equal(
    fixedCountryColors(["DE"], fixed, "grigio").get("DE"),
    fixedCountryColors(["EL", "PT", "DE"], fixed, "grigio").get("DE"),
    "la Germania ha la stessa tinta in ogni selezione"
  );
  // /europa usa questa regola, non l'assegnazione in ordine.
  const source = readSiteModule("europe.ts");
  assert.match(source, /fixedCountryColors\(historyGeos, siteTheme\(\)\.countryColors, siteTheme\(\)\.aggregateGrey\)/);
  assert.doesNotMatch(source, /assignCountryColors/);
});

// europe-debt.json è la fetta di europe.json che legge il confronto dentro /debito-pubblico: le fonti
// ufficiali del debito e della popolazione, le due serie e nient'altro, e gli stessi numeri del file
// intero (il prossimo sync li riscrive insieme; uno committato senza l'altro qui si vede).
void test("europe-debt.json è la fetta del debito di europe.json, con le sue fonti ufficiali", async () => {
  const read = async (file: string): Promise<unknown> => JSON.parse(await readFile(new URL(`../public/data/${file}`, import.meta.url), "utf8"));
  const debt = await read("europe-debt.json");
  if (!isEuropeDebtSnapshot(debt)) throw new SnapshotShapeError("public/data/europe-debt.json", "Snapshot europe-debt.json non nella forma attesa");
  validateDebtSnapshot(decodeEuropeSnapshot(debt));
  const full = await read("europe.json");
  if (!isEuropeWireSnapshot(full)) throw new SnapshotShapeError("public/data/europe.json", "Snapshot europe.json non nella forma attesa");
  assert.deepEqual(debt, encodeEuropeSnapshot(debtSlice(decodeEuropeSnapshot(full))));
  assert.throws(() => {
    validateDebtSnapshot(decodeEuropeSnapshot(full));
  }, "il file intero non passa per la fetta");
});

// europe.json viaggia compatto (primo anno, valori in fila, note solo dove ci sono): letto come lo
// legge la pagina, ogni cella e ogni intervallo di anni sono quelli dello snapshot scritto.
void test("europe.json compatto si rilegge cella per cella, anche con buchi e note", () => {
  const { snapshot, put } = snapshotFixture();
  put("debt", "PC_GDP", "IT", 2010, 119.2);
  put("debt", "PC_GDP", "IT", 2012, 123.4, "p");
  put("debt", "PC_GDP", "FR", 2011, 90.1, "b");
  put("debt", "MIO_EUR", "IT", 2012, 1_990_000);
  put("populationJanuary", "NR", "IT", 2013, 59_685_227, "e");
  const wire = encodeEuropeSnapshot(snapshot);
  assert.deepEqual(wire.series.debt?.PC_GDP?.["IT"], { from: 2010, values: [119.2, null, 123.4], flags: { "2012": "p" } });
  const back = decodeEuropeSnapshot(wire);
  for (const geo of ["IT", "FR", "DE"])
    for (let year = 2009; year <= 2014; year++)
      for (const unit of ["gdp", "perCapita"] as const)
        assert.deepEqual(observation(back, "debt", unit, geo, year), observation(snapshot, "debt", unit, geo, year), `${geo} ${year} ${unit}`);
  assert.deepEqual(historyYears(back, "debt", "gdp", ["IT", "FR"]), historyYears(snapshot, "debt", "gdp", ["IT", "FR"]));
  assert.ok(isEuropeWireSnapshot(JSON.parse(JSON.stringify(wire))));
  assert.ok(!isEuropeWireSnapshot(JSON.parse(JSON.stringify(snapshot))), "la forma vecchia, un oggetto per anno, non passa");
});
