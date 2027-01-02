import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { OfficialHostError, SnapshotShapeError } from "../scripts/errors.ts";
import { buildSpeedCameras, syncSpeedCameras, validateSpeedCameras } from "../scripts/sync-speed-cameras.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { approvedShare, finesOf, speedCamerasBlocks, speedCamerasHead, speedCamerasTexts, speedCamerasWidths } from "../src/site/speed-cameras-model.ts";
import { isSpeedCamerasSnapshot, type SpeedCamerasSnapshot } from "../src/site/types.ts";

const IT = translator({});
const plain = (value: string | undefined): string => must(value, "una scritta").replaceAll("\u00a0", " ");

function published(): SpeedCamerasSnapshot {
  const payload: unknown = JSON.parse(readFileSync(new URL("../public/data/speed-cameras.json", import.meta.url), "utf8"));
  assert.ok(isSpeedCamerasSnapshot(payload));
  return payload;
}

// Valori inventati, per non legare le prove ai numeri pubblicati: 30 in regola e 10 spenti.
function invented(): SpeedCamerasSnapshot {
  const good = buildSpeedCameras();
  const url = "https://www.istat.it/x";
  return {
    ...good,
    census: { date: "2030-03-02", approved: 30, off: 10 },
    regions: good.regions.map(({ name }, index) => ({ name, off: index === 0 ? 7 : index === 1 ? 3 : 0 })),
    yearly: [
      { year: 2028, roadPolice: 1_000_000, carabinieri: 500_000, localPolice: 1_500_000, url },
      { year: 2029, roadPolice: 250_000, carabinieri: 250_000, localPolice: 1_500_000, url }
    ]
  };
}

void test("Autovelox: il file pubblicato è quello dello script, e si riscrive uguale", async () => {
  assert.deepEqual(published(), buildSpeedCameras());
  const folder = mkdtempSync(join(tmpdir(), "velox-"));
  const file = join(folder, "speed-cameras.json");
  await syncSpeedCameras(file);
  assert.equal(readFileSync(file, "utf8"), readFileSync(new URL("../public/data/speed-cameras.json", import.meta.url), "utf8"));
  rmSync(folder, { recursive: true });
});

void test("Autovelox: fonti non ufficiali, somme che non tornano, fasce staccate e anni mancanti fermano la scrittura", () => {
  const good = invented();
  assert.doesNotThrow(() => {
    validateSpeedCameras(good);
  });
  assert.throws(() => {
    validateSpeedCameras({ ...good, source: { ...good.source, url: "https://example.com/x" } });
  }, OfficialHostError);
  const [first, second] = [must(good.bands[0], "prima fascia"), must(good.bands[1], "seconda fascia")];
  for (const broken of [
    { ...good, census: { ...good.census, off: 11 } },
    { ...good, regions: good.regions.slice(1) },
    { ...good, regions: [...good.regions].reverse() },
    { ...good, bands: [first, { ...second, over: 20 }, ...good.bands.slice(2)] },
    { ...good, bands: [first, { ...second, minimum: 1 }, ...good.bands.slice(2)] },
    { ...good, bands: good.bands.slice(0, 2) },
    { ...good, yearly: [...good.yearly].reverse() },
    { ...good, yearly: good.yearly.map(row => ({ ...row, localPolice: 0 })) }
  ])
    assert.throws(() => {
      validateSpeedCameras(broken);
    }, SnapshotShapeError);
});

void test("Autovelox: frase, quota e quadratini dicono lo stesso conteggio", () => {
  const data = invented();
  const words = speedCamerasTexts(IT, "it-IT", data);
  assert.equal(approvedShare(data), 75);
  assert.equal(plain(words["velox-lead"]), "Il 2 marzo 2030 erano in regola 30 autovelox su 40. Gli altri 10 sono stati spenti.");
  assert.equal(words["velox-phone-value"], "75 su 100");
  assert.equal(words["velox-share-off"], "25 spenti");
  const cells = [1, 2, 3, 4].map(row => Number.parseFloat(must(speedCamerasWidths(data)[`velox-share-row-${String(row)}`], "una riga")) / 4);
  assert.equal(
    cells.reduce((sum, value) => sum + value, 0),
    75
  );
  assert.match(speedCamerasHead(IT, "it-IT", data).title, /^Autovelox omologati: 30 in regola, 10 spenti$/);
});

void test("Autovelox: le fasce partono dove finisce quella prima e le barre sono in proporzione alla multa minima", () => {
  const data = published();
  const words = speedCamerasTexts(IT, "it-IT", data);
  assert.deepEqual(
    [1, 2, 3, 4].map(index => plain(words[`velox-band-${String(index)}-name`])),
    ["Fino a 10 km/h", "Oltre 10 e fino a 40 km/h", "Oltre 40 e fino a 60 km/h", "Oltre 60 km/h"]
  );
  const widths = speedCamerasWidths(data);
  const ratios = data.bands.map((band, index) => Number.parseFloat(must(widths[`velox-band-${String(index + 1)}`], "una barra")) / band.minimum);
  for (const ratio of ratios) assert.ok(Math.abs(ratio - must(ratios[0], "la prima")) < 0.002);
  assert.match(plain(words["velox-cost-discount"]), /29,40 € invece di 42 €/);
});

void test("Autovelox: una riga per territorio, una colonna per anno, e i totali sono la somma dei tre corpi", () => {
  const data = invented();
  const blocks = speedCamerasBlocks("it-IT", data);
  assert.equal(blocks.spenti.split("<li").length - 1, 21);
  assert.equal(blocks.multe.split("<li>").length - 1, 2);
  assert.equal(finesOf(must(data.yearly.at(-1), "l'ultimo anno")), 2_000_000);
  assert.match(blocks["multe-tabella"], /<td>2\.000\.000<\/td><\/tr>$/);
  const words = speedCamerasTexts(IT, "it-IT", data);
  assert.equal(plain(words["velox-fines-value"]), "2,00 milioni");
  assert.match(plain(words["velox-fines-local"]), /^Nel 2029 75 multe su 100/);
});

void test("Autovelox: in inglese ogni scritta è tradotta", () => {
  for (const [key, value] of Object.entries(speedCamerasTexts(translator(EN), "en-GB", published())))
    assert.doesNotMatch(value, /\b(?:multe|autovelox|spenti|oltre|nel|regola)\b/i, key);
});
