// La regola della lettura alla cieca: la sezione dopo arriva solo a chi ha scritto che cosa ha
// capito e che cosa si aspetta. Se il cancello cede, i conteggi del rapporto non valgono.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isRecord } from "../scripts/guards.ts";

const SECTIONS_SCRIPT = join(import.meta.dirname, "../scripts/blind-sections.ts");
const GOT = "Le pensioni pesano molto";
const EXPECTS = "Vorrei sapere come è cambiato";

function run(script: string, ...args: string[]): { readonly ok: boolean; readonly out: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  return { ok: status === 0, out: `${stdout}${stderr}` };
}

void test("una sezione alla volta, e solo dopo la nota e l'attesa del lettore", async context => {
  const folder = await mkdtemp(join(tmpdir(), "prova-lettura-"));
  context.after(() => rm(folder, { recursive: true, force: true }));
  const plan = join(folder, "pensioni.txt");
  await writeFile(plan, "Quanto pesano?\n15,85 euro ogni 100.\n\nCome è cambiato?\nEra 13,37.\n");
  const prepared = run(SECTIONS_SCRIPT, "--plan", plan);
  assert.ok(prepared.ok, prepared.out);
  const args: unknown = JSON.parse(prepared.out.trim().split("\n").at(-1) ?? "");
  assert.ok(isRecord(args) && typeof args["next"] === "string");
  assert.deepEqual(args["pages"], [{ name: "pensioni", sections: 2 }]);
  const next = args["next"];
  context.after(() => rm(join(next, "../.."), { recursive: true, force: true }));

  const first = run(next, "r1", "pensioni");
  assert.match(await readFile(first.out.replace("Section 1 of pensioni: ", "").trim(), "utf8"), /^Quanto pesano\?/);
  assert.equal(run(next, "r1", "pensioni").ok, false, "senza note");
  assert.equal(run(next, "r1", "pensioni", GOT, "boh").ok, false, "attesa troppo corta");
  assert.equal(run(next, "r1", "altra").ok, false, "pagina che non c'è");

  const second = run(next, "r1", "pensioni", GOT, EXPECTS);
  assert.match(await readFile(second.out.replace("Section 2 of pensioni: ", "").trim(), "utf8"), /^Come è cambiato\?/);
  assert.equal(run(next, "r1", "pensioni", GOT, EXPECTS).ok, false, "dalla seconda in poi serve dire se era quella attesa");
  assert.match(run(next, "r1", "pensioni", GOT, EXPECTS, "yes").out, /last section/);
  assert.match(run(next, "r1", "pensioni", GOT, EXPECTS, "no").out, /last section/);

  const notes: unknown = JSON.parse(await readFile(join(next, "../../notes/r1-pensioni.json"), "utf8"));
  assert.deepEqual(notes, [
    { section: 1, understood: GOT, expects: EXPECTS },
    { section: 2, understood: GOT, expects: EXPECTS, matched: "yes" }
  ]);

  // Un lettore fermo a metà non conta come un «no»: la colonna delle risposte lo dice.
  run(next, "r2", "pensioni");
  for (const stray of ["kept/.DS_Store", "kept/pensioni/.DS_Store"]) await writeFile(join(next, "../..", stray), "");
  const counts = run(join(import.meta.dirname, "../scripts/blind-counts.ts"), join(next, "../.."));
  assert.ok(counts.ok, counts.out);
  assert.doesNotMatch(counts.out, /2 → 3/);
  assert.match(counts.out, /pensioni: 2 lettori/);
  assert.match(counts.out, /\| 1 → 2 \| 1 \| 0 \| 0 \| 1 \|/);
});
