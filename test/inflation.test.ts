import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { NIC_ANNUAL_CHANGE, buildIndex, buildSnapshot } from "../scripts/sync-inflation.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { isInflationSnapshot, isStateAccountSnapshot } from "../src/site/types.ts";

void test("l'indice si incatena correttamente dal primo anno della serie", () => {
  const index = buildIndex(NIC_ANNUAL_CHANGE);
  assert.equal(index[2003], 100);
  const expected2004 = 100 * 1.022;
  assert.ok(Math.abs(must(index[2004], "index[2004]") - expected2004) < 1e-9);
  // Un anno con inflazione più alta deve sempre far crescere l'indice.
  assert.ok(must(index[2023], "index[2023]") > must(index[2022], "index[2022]"));
  assert.ok(must(index[2022], "index[2022]") > must(index[2021], "index[2021]"));
});

void test("la serie copre tutti gli anni del conto dello Stato e resta un ordine di grandezza plausibile", async () => {
  const path = new URL("../public/data/state-account.json", import.meta.url);
  const raw: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isStateAccountSnapshot(raw)) throw new SnapshotShapeError(path.pathname, "forma inattesa per state-account.json");
  const account = raw;
  const snapshot = buildSnapshot();
  for (const row of account.series) {
    assert.ok(Number.isFinite(snapshot.index[row.year]), `Indice mancante per il ${row.year}`);
  }
  // Da inizio serie a oggi l'indice non deve né restare fermo né esplodere: l'inflazione
  // cumulata 2003-2025 è nota per essere moderata (qualche decina di punti percentuale).
  const cumulative = must(snapshot.index[snapshot.latestYear], "index[latestYear]") / must(snapshot.index[snapshot.startYear], "index[startYear]");
  assert.ok(cumulative > 1.2 && cumulative < 2, `Variazione cumulata inattesa: ${cumulative}`);
});

void test("lo snapshot cita la fonte ISTAT e distingue l'indice dal dato BDAP", async () => {
  const path = new URL("../public/data/inflation.json", import.meta.url);
  const raw: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isInflationSnapshot(raw)) throw new SnapshotShapeError(path.pathname, "forma inattesa per inflation.json");
  const data = raw;
  assert.match(new URL(data.source.url).hostname, /(^|\.)istat\.it$/);
  assert.ok(data.source.label.toLowerCase().includes("istat"));
  assert.equal(data.rates.length, Object.keys(data.index).length);
  assert.deepEqual(data.index, buildIndex(data.rates));
});
