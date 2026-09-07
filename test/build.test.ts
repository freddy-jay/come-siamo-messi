import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSite } from "../scripts/build-site.ts";

// site-assets.json e' un elenco di percorsi: qui si controlla solo la forma, cosi'
// come faceva implicitamente il codice non tipizzato (un elemento non stringa avrebbe
// comunque fatto fallire una readFile piu' sotto).
function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

void test("deployment includes only listed assets and preserves JSON values", async () => {
  const root = await mkdtemp(join(tmpdir(), "site-build-"));
  await mkdir(join(root, "public/data"), { recursive: true });
  await writeFile(join(root, "public/index.html"), "<h1>Site</h1>");
  const data = { text: "€ e pensioni", missing: null, values: [1.2345, 0, -2] };
  await writeFile(join(root, "public/data/example.en.json"), JSON.stringify(data, null, 2));
  await writeFile(join(root, "public/screenshot.png"), "private image");
  await writeFile(join(root, "public/notes.html"), "private notes");
  await writeFile(join(root, "README.md"), "internal docs");
  await writeFile(join(root, "site-assets.json"), JSON.stringify(["index.html", "data/example.en.json"]));
  await buildSite(root);
  assert.deepEqual((await readdir(join(root, "dist"))).sort(), ["data", "index.html"]);
  assert.equal(await readFile(join(root, "dist/index.html"), "utf8"), "<h1>Site</h1>");
  const result = await readFile(join(root, "dist/data/example.en.json"), "utf8");
  assert.deepEqual(JSON.parse(result), data);
  assert.equal(result, JSON.stringify(data));
  await writeFile(join(root, "dist/stale.png"), "previous deployment");
  await buildSite(root);
  assert.ok(!(await readdir(join(root, "dist"))).includes("stale.png"));
});

void test("deployment rejects paths outside the public directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "site-build-"));
  await writeFile(join(root, "site-assets.json"), '["../secret.txt"]');
  await assert.rejects(buildSite(root), /Invalid asset/);
});

void test("the real deployment builds every listed asset without changing its contents", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  await buildSite(root);
  const manifest: unknown = JSON.parse(await readFile(join(root, "site-assets.json"), "utf8"));
  if (!isStringArray(manifest)) throw new Error("site-assets.json must contain a list of strings");
  for (const file of manifest) {
    const source = await readFile(join(root, "public", file));
    const output = await readFile(join(root, "dist", file));
    if (file.endsWith(".json")) assert.deepEqual(JSON.parse(output.toString("utf8")), JSON.parse(source.toString("utf8")), file);
    else assert.deepEqual(output, source, file);
  }
});
