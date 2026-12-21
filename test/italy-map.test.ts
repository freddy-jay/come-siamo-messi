import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAP_PAGES, mapInputs, withMap } from "../scripts/build-map.ts";
import { OFFICIAL_HOST, TERRITORIES, anchorOf, archiveUrl, inside, readDbf, simplifyRing, syncItalyMap, validateMap } from "../scripts/sync-italy-map.ts";
import { translator } from "../src/site/leads.ts";
import { MAP_VIEWS, halfPeople, mapSvg, mapView, spikeStyles } from "../src/site/map-model.ts";
import { isItalyMapSnapshot } from "../src/site/types.ts";

const t = translator({});
const inputs = mapInputs();

void test("italy-map.json: 21 territori CPT, contorni e punti dentro la mappa, fonte ISTAT", () => {
  assert.ok(isItalyMapSnapshot(inputs.map));
  validateMap(inputs.map);
  assert.deepEqual(new Set(inputs.map.territories.map(item => item.code)), new Set(TERRITORIES.map(item => item.code)));
  assert.ok(OFFICIAL_HOST.test(new URL(inputs.map.source.url).hostname), inputs.map.source.url);
  // Il disegno resta leggero: la pagina lo porta nell'HTML.
  assert.ok(JSON.stringify(inputs.map).length < 60_000);
});

void test("sync-italy-map: l'archivio viene da istat.it e un host diverso non passa", async () => {
  assert.equal(new URL(archiveUrl(2026)).hostname, "www.istat.it");
  assert.ok(!OFFICIAL_HOST.test("istat.it.example.com"));
  const directory = await mkdtemp(join(tmpdir(), "italy-map-"));
  const output = join(directory, "italy-map.json");
  const fetchImpl: typeof fetch = () => Promise.resolve(new Response("non trovato", { status: 404 }));
  await assert.rejects(syncItalyMap({ output, fetchImpl, now: new Date("2026-12-21T00:00:00Z") }));
  await assert.rejects(readFile(output), "con l'errore nessun file viene scritto");
});

void test("sync-italy-map: semplificazione, punto interno e tabella .dbf", () => {
  const line = [
    [0, 0],
    [1, 0.01],
    [2, 0],
    [3, 0.02],
    [4, 0]
  ] as const;
  assert.deepEqual(simplifyRing(line, 0.5), [
    [0, 0],
    [4, 0]
  ]);
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10]
  ] as const;
  assert.ok(inside([5, 5], square));
  assert.ok(!inside([15, 5], square));
  // Una mezzaluna: il baricentro cade fuori, il punto della colonna no.
  const crescent = [
    [0, 0],
    [10, 0],
    [10, 2],
    [2, 2],
    [2, 8],
    [10, 8],
    [10, 10],
    [0, 10]
  ] as const;
  assert.ok(inside(anchorOf(crescent), crescent));
  // Un .dbf con un campo testo COD_REG lungo 2 e due righe.
  const header = Buffer.alloc(32);
  header.writeUInt32LE(2, 4);
  header.writeUInt16LE(32 + 32 + 1, 8);
  header.writeUInt16LE(1 + 2, 10);
  const field = Buffer.alloc(32);
  field.write("COD_REG", 0, "latin1");
  field.write("C", 11, "latin1");
  field.writeUInt8(2, 16);
  const rows = Buffer.from(" 01 20", "latin1");
  const dbf = Buffer.concat([header, field, Buffer.from([0x0d]), rows]);
  assert.deepEqual(readDbf(dbf), [{ COD_REG: "01" }, { COD_REG: "20" }]);
});

void test("mappa: ogni vista ha 21 territori, la più lunga vale 1 e la tabella va dal più alto al più basso", () => {
  for (const view of MAP_VIEWS) {
    const model = mapView(t, "it-IT", inputs.accounts, view);
    assert.ok(model, view);
    assert.equal(model.data.length, 21, view);
    assert.equal(Math.max(...model.data.map(item => Math.abs(item.share))), 1, view);
    const values = model.data.map(item => item.value);
    assert.deepEqual(
      values,
      [...values].sort((a, b) => b - a),
      view
    );
    const svg = mapSvg(t, inputs.map, model);
    assert.equal(svg.match(/class="map-spike"/g)?.length, 21, view);
  }
  const residual = mapView(t, "it-IT", inputs.accounts, "residual");
  assert.ok(
    residual?.data.some(item => item.share < 0),
    "in «Entrate meno spese» qualche colonna scende"
  );
  assert.ok(
    residual?.data.filter(item => item.value < 0).every(item => item.label.startsWith("\u2212")),
    "il meno vero"
  );
});

void test("mappa: metà degli abitanti e la scala delle colonne", () => {
  assert.equal(halfPeople([{ population: 5 }, { population: 3 }, { population: 2 }]), 1);
  assert.equal(halfPeople([{ population: 4 }, { population: 3 }, { population: 3 }]), 2);
  assert.deepEqual(spikeStyles(0.5), { up: "transform:scaleY(0.5)", down: "transform:scaleY(0)" });
  assert.deepEqual(spikeStyles(-0.25), { up: "transform:scaleY(0)", down: "transform:scaleY(0.25)" });
});

void test("mappa-italia.html: mappa e tabella nell'HTML sono quelle dello snapshot (npm run build:leads)", () => {
  for (const page of MAP_PAGES) {
    const html = readFileSync(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.equal(withMap(html, page.startsWith("en/") ? "en" : "it", inputs), html, page);
  }
});
