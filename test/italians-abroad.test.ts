import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ABROAD_PAGES, readItaliansAbroad, withAbroad } from "../scripts/build-abroad.ts";
import {
  BALANCE_URL,
  BORN_URL,
  ISTAT_HOST,
  parseBorn,
  parsePlaces,
  parseTotals,
  PLACES_HOST,
  PLACES_URL,
  REGIONS_URL
} from "../scripts/sync-italians-abroad.ts";
import { abroadTexts, bubbleMarks, countriesCsv, rankCountries, regionNames, regionPick } from "../src/site/abroad-model.ts";
import { BUBBLE_HEIGHT, BUBBLE_WIDTH, bubbleMap } from "../src/site/bubble-map.ts";
import { translator } from "../src/site/leads.ts";

const data = readItaliansAbroad();
const t = translator({});
const add = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);

void test("italians-abroad.json: host ufficiali, paesi e regioni che fanno i totali", () => {
  for (const url of [BALANCE_URL, REGIONS_URL, BORN_URL]) assert.match(new URL(url).hostname, ISTAT_HOST);
  assert.match(new URL(PLACES_URL).hostname, PLACES_HOST);
  assert.ok(!ISTAT_HOST.test("demo.istat.it.example.com"));
  assert.equal(add(data.countries.map(country => country[4])), data.total);
  assert.equal(add(data.countries.map(country => add(country[5]))), data.start);
  assert.equal(new Set(data.countries.map(country => country[0])).size, data.countries.length);
  assert.equal(data.regions.length, 20);
});

void test("italiani nel mondo: cerchi in proporzione, dentro il riquadro e non sovrapposti, in ogni regione", () => {
  for (const region of [null, ...data.regions.keys()]) {
    const places = data.countries.map(country => ({
      id: country[0],
      longitude: country[2],
      latitude: country[3],
      value: region === null ? country[4] : (country[5][region] ?? 0)
    }));
    const bubbles = bubbleMap(places);
    const value = new Map(places.map(place => [place.id, place.value]));
    const [first, second] = [...bubbles].sort((a, b) => b.radius - a.radius);
    assert.ok(first !== undefined && second !== undefined);
    assert.ok(Math.abs((first.radius / second.radius) ** 2 - (value.get(first.id) ?? 0) / (value.get(second.id) ?? 1)) < 1e-6);
    for (const [index, a] of bubbles.entries()) {
      assert.ok(a.x - a.radius >= 0 && a.x + a.radius <= BUBBLE_WIDTH && a.y - a.radius >= 0 && a.y + a.radius <= BUBBLE_HEIGHT, a.id);
      for (const b of bubbles.slice(index + 1))
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > (a.radius + b.radius) * 0.97 - 1, `${String(region)}: ${a.id} copre ${b.id}`);
    }
  }
});

void test("italiani nel mondo: la frase dice il totale e i primi paesi, la regione si riconosce dal nome", () => {
  const lead = abroadTexts(t, "it-IT", data)["abroad-lead"] ?? "";
  assert.match(lead, /6\.603\.579/);
  assert.match(lead, /Argentina e Germania/);
  const veneto = regionPick(data, "Veneto");
  assert.equal(rankCountries(data, veneto)[0]?.iso, "BR");
  assert.equal(regionPick(data, "Atlantide"), null);
  assert.ok(regionNames(data).every(name => !name.includes("/")));
  assert.equal(bubbleMarks("it-IT", data, null).length, rankCountries(data, null).length);
  assert.equal(countriesCsv(t, "it-IT", data).rows.length, data.countries.length);
});

void test("sync-italians-abroad: file di forma diversa fermano la lettura", () => {
  assert.throws(() => parseTotals("Anno;Paese\n2025;Francia", BALANCE_URL), /colonne inattese/);
  assert.throws(() => parseTotals("Codice Paese;Codice sesso\n1;9;3", BALANCE_URL), /colonne/);
  assert.throws(() => parsePlaces({}), /elenco dei paesi/);
  assert.throws(() => parseBorn(undefined), /Prospetto 5/);
});

void test("italiani-nel-mondo.html: cerchi, menu e regioni sono quelli dello snapshot (npm run build:leads)", () => {
  for (const page of ABROAD_PAGES) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.equal(withAbroad(html, page.startsWith("en/") ? "en" : "it", data), html, page);
  }
});
