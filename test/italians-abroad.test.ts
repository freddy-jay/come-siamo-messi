import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ABROAD_PAGES, readItaliansAbroad, readWorldShapes, withAbroad } from "../scripts/build-abroad.ts";
import {
  BALANCE_URL,
  BORN_URL,
  GRADUATES_URL,
  ISTAT_HOST,
  parseBorn,
  parsePlaces,
  parseTotals,
  PLACES_HOST,
  PLACES_URL,
  parseAges,
  parseResidentGraduates,
  parseResidents,
  REGIONS_URL,
  RESIDENT_GRADUATES_URL,
  RESIDENTS_HOST,
  RESIDENTS_URL
} from "../scripts/sync-italians-abroad.ts";
import { abroadTexts } from "../src/site/abroad-steps.ts";
import { abroadScene, countriesCsv, namesToWrite, rankCountries, regionNames, regionPick } from "../src/site/abroad-model.ts";
import { fitView } from "../src/site/population-relief.ts";
import { between, countryGrid, type CountryShapes, countryShapes, heightsOf, keyPeople, namePlaces, stillView, WORLD_TURN } from "../src/site/world-relief.ts";
import { translator } from "../src/site/leads.ts";

const data = readItaliansAbroad();
const shapes = readWorldShapes();
const views: Readonly<Record<"world" | "europe", CountryShapes>> = {
  world: countryShapes(shapes.world, shapes.ids),
  europe: countryShapes(shapes.europe, shapes.ids)
};
const t = translator({});
const add = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);

void test("italians-abroad.json: host ufficiali, paesi e regioni che fanno i totali", () => {
  assert.match(new URL(RESIDENTS_URL).hostname, RESIDENTS_HOST);
  assert.equal(add(data.leaversByAge), data.moves.at(-1)?.left);
  assert.deepEqual(
    data.moves.map(move => move.year),
    [2022, 2023, 2024, data.year]
  );
  // La somma delle regioni è la popolazione italiana al 1° gennaio.
  assert.ok(add(data.regionResidents) > 58_000_000 && add(data.regionResidents) < 60_000_000);
  assert.match(new URL(RESIDENT_GRADUATES_URL).hostname, RESIDENTS_HOST);
  for (const url of [BALANCE_URL, REGIONS_URL, BORN_URL, GRADUATES_URL]) assert.match(new URL(url).hostname, ISTAT_HOST);
  assert.match(new URL(PLACES_URL).hostname, PLACES_HOST);
  assert.ok(!ISTAT_HOST.test("demo.istat.it.example.com"));
  assert.equal(add(data.countries.map(country => country[4])), data.total);
  assert.equal(add(data.countries.map(country => add(country[5]))), data.start);
  assert.equal(new Set(data.countries.map(country => country[0])).size, data.countries.length);
  assert.equal(data.regions.length, 20);
});

void test("italiani nel mondo: ogni paese contato ha un posto sulla carta e l'altezza è in proporzione alle persone", () => {
  const missing = data.countries.filter(country => !views.world.cellsOf.has(country[0]));
  assert.deepEqual(missing, []);
  // Nella vista da vicino manca solo la Russia, detta nei dettagli.
  assert.deepEqual(
    data.countries.filter(country => country[1] === 1 && !views.europe.cellsOf.has(country[0])).map(country => country[0]),
    ["RU"]
  );
  for (const region of [null, ...data.regions.keys()])
    for (const view of ["world", "europe"] as const) {
      const scene = abroadScene("it-IT", data, region, view);
      const grid = countryGrid(views[view], heightsOf(scene.people), scene.highest, scene.top);
      assert.equal(scene.top.size, 10);
      for (const [id, people] of scene.people) {
        const cell = views[view].cellsOf.get(id)?.[0];
        if (cell !== undefined) assert.equal(grid.cells[cell], people, id);
      }
      assert.ok(keyPeople(scene.highest) <= scene.highest / 2);
    }
});

void test("italiani nel mondo: da una scelta all'altra le altezze passano per la via di mezzo", () => {
  const from = heightsOf(
    new Map([
      ["AR", 10],
      ["DE", 5]
    ])
  );
  const to = heightsOf(
    new Map([
      ["DE", 8],
      ["FR", 4]
    ])
  );
  assert.deepEqual(
    [...between(from, to, 0.5)],
    [
      ["DE", 0.75],
      ["FR", 0.25]
    ]
  );
  assert.deepEqual([...between(from, to, 1)], [...to]);
});

void test("italiani nel mondo: i primi quattro paesi hanno il nome sul telefono, e i nomi non si coprono", () => {
  for (const view of ["world", "europe"] as const) {
    const scene = abroadScene("it-IT", data, null, view);
    const grid = countryGrid(views[view], heightsOf(scene.people), scene.highest, scene.top);
    const named = namePlaces(views[view], grid, stillView(grid), scene.names, 350).map(place => place.id);
    for (const { id } of scene.names.slice(0, 4)) assert.ok(named.includes(id), `${view}: ${id}`);
    // Girando la carta un paese nascosto perde il nome, ma ne resta sempre qualcuno.
    for (const turn of [-180, -90, 90])
      assert.ok(namePlaces(views[view], grid, fitView(grid, turn, 1000, 750), scene.names, 350).length > 2, `${view} ${String(turn)}°`);
  }
});

void test("italiani nel mondo: la frase dice il totale e i primi paesi, la regione si riconosce dal nome", () => {
  const lead = abroadTexts(t, "it-IT", data)["abroad-lead"] ?? "";
  assert.match(lead, /6\.603\.579/);
  assert.match(lead, /Argentina e Germania/);
  const texts = abroadTexts(t, "it-IT", data);
  assert.equal(texts["abroad-age-value"], "57");
  assert.match(texts["abroad-region-label"] ?? "", /^Molise/);
  assert.equal(texts["abroad-region-value"], "35,4");
  const veneto = regionPick(data, "Veneto");
  assert.equal(rankCountries(data, veneto)[0]?.iso, "BR");
  assert.equal(regionPick(data, "Atlantide"), null);
  assert.ok(regionNames(data).every(name => !name.includes("/")));
  assert.equal(countriesCsv(t, "it-IT", data).rows.length, data.countries.length);
});

void test("italiani nel mondo: i laureati di chi parte e di chi vive in Italia sono dello stesso anno e della stessa età", () => {
  const { leavers, residents, from, to } = data.graduates;
  assert.deepEqual([from, to], [25, 34]);
  assert.equal(leavers.at(-1)?.year, data.year);
  assert.deepEqual(
    residents.map(item => item.year),
    leavers.map(item => item.year)
  );
  const texts = abroadTexts(t, "it-IT", data);
  assert.deepEqual([texts["abroad-degree-value"], texts["abroad-degree-left"], texts["abroad-degree-stayed"]], ["46", "46", "34"]);
  assert.match(texts["abroad-degree-left-note"] ?? "", /45,6 su 100 .*38,7 nel 2019/);
});

void test("italiani nel mondo: sul telefono il mondo ha solo i primi quattro nomi, l'Europa e gli schermi larghi tutti", () => {
  const { names } = abroadScene("it-IT", data, null, "world");
  assert.deepEqual(namesToWrite(names, "world", 350), names.slice(0, 4));
  assert.equal(namesToWrite(names, "world", 900).length, 10);
  assert.equal(namesToWrite(names, "europe", 350).length, 10);
});

void test("sync-italians-abroad: file di forma diversa fermano la lettura", () => {
  assert.throws(() => parseTotals("Anno;Paese\n2025;Francia", BALANCE_URL), /colonne inattese/);
  assert.throws(() => parseTotals("Codice Paese;Codice sesso\n1;9;3", BALANCE_URL), /colonne/);
  assert.throws(() => parsePlaces({}), /elenco dei paesi/);
  assert.throws(() => parseBorn(undefined), /Prospetto 5/);
  assert.throws(() => parseAges(undefined), /Figura 1/);
  assert.throws(() => parseResidentGraduates({}), /laureati/);
  const series = (year: number): unknown => ({ size: [1, 1], dimension: { time: { category: { index: { [String(year)]: 0 } } } }, value: { 0: 34 } });
  assert.deepEqual(parseResidentGraduates(series(2025)), [{ year: 2025, share: 34 }]);
  assert.throws(() => parseResidentGraduates(series(2024)), /non arrivano al 2025/);
  assert.throws(() => parseResidents({}, ["Molise"]), /abitanti/);
});

void test("italiani-nel-mondo.html: nomi, misura, menu e regioni sono quelli dello snapshot (npm run build:leads)", () => {
  for (const page of ABROAD_PAGES) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.equal(withAbroad(html, page.startsWith("en/") ? "en" : "it", data, views.world), html, page);
    assert.match(html, new RegExp(`data-relief-turns="${String(WORLD_TURN)}"`), "i pulsanti partono dal giro dell'immagine");
  }
});
