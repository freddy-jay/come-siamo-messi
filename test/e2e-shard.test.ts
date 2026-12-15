// Le fette della suite e2e (E2E_SHARD, test/e2e/harness.ts): ogni controllo cade in una fetta sola,
// sempre la stessa, e le fette si spartiscono i controlli senza lasciarne una vuota.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { parseShard, shardOfName } from "./e2e/harness.ts";

void test("E2E_SHARD si legge come «<i>/<n>» e rifiuta il resto", () => {
  assert.equal(parseShard(undefined), null);
  assert.equal(parseShard(""), null);
  assert.deepEqual(parseShard("3/8"), { index: 3, total: 8 });
  for (const wrong of ["0/8", "9/8", "3", "a/b", "3/0", " 3/8"]) assert.throws(() => parseShard(wrong), /E2E_SHARD/);
});

void test("ogni nome cade in una fetta sola e sempre nella stessa, e otto fette sono tutte usate", () => {
  const names = Array.from({ length: 1500 }, (_, i) => `SITO-${String(i).padStart(2, "0")}: controllo ${i}`);
  const counts = new Array<number>(8).fill(0);
  for (const name of names) {
    const shard = shardOfName(name, 8);
    assert.ok(shard >= 1 && shard <= 8);
    assert.equal(shardOfName(name, 8), shard);
    counts[shard - 1] = (counts[shard - 1] ?? 0) + 1;
  }
  for (const count of counts) assert.ok(count > 1500 / 8 / 2, `una fetta troppo piccola: ${counts.join(", ")}`);
  assert.equal(shardOfName("qualunque", 1), 1);
});

void test("la matrice del workflow e2e elenca le fette da 1 a SHARDS", async () => {
  const workflow = await readFile(new URL("../.github/workflows/e2e.yml", import.meta.url), "utf8");
  const shards = /^\s+SHARDS: (\d+)$/m.exec(workflow);
  assert.notEqual(shards, null, "SHARDS in env");
  const total = Number(shards?.[1]);
  const expected = `[${Array.from({ length: total }, (_, i) => i + 1).join(", ")}]`;
  assert.ok(workflow.includes(`'${expected}'`), `la matrice è ${expected}`);
});
