import test from "node:test";
import assert from "node:assert/strict";
import { appKeys, extractKeys } from "../scripts/i18n-keys.mjs";
import { EN } from "../public/i18n/en.js";

const placeholders = text => (text.match(/\{\d+\}/g) ?? []).sort();

test("extractKeys legge i template con valori, annidamenti ed escape come fa t()", () => {
  const source = "a(t`Ciao`); b(t`Altre ${n} voci di ${x ? `${y}` : \"z\"}`); obj.t`no`; fmt`no`; t`con \\`backtick\\``";
  assert.deepEqual(extractKeys(source), ["Ciao", "Altre {0} voci di {1}", "con `backtick`"]);
});

test("ogni t`…` di app.js ha la traduzione inglese in public/i18n/en.js", () => {
  const missing = appKeys().filter(key => !(key in EN));
  assert.deepEqual(missing, [], "chiavi senza traduzione: node scripts/i18n-keys.mjs --missing");
});

test("le traduzioni inglesi usano gli stessi segnaposto della chiave italiana", () => {
  for (const key of appKeys()) {
    if (!(key in EN)) continue;
    assert.deepEqual(placeholders(EN[key]), placeholders(key), key);
    assert.ok(EN[key].trim().length > 0, `traduzione vuota: ${key}`);
  }
});

test("public/i18n/en.js non contiene chiavi che app.js non usa più", () => {
  const used = new Set(appKeys());
  const stale = Object.keys(EN).filter(key => !used.has(key));
  assert.deepEqual(stale, []);
});

test("app.js usa solo la forma t`…`: t(\"…\") sfuggirebbe all'estrattore e resterebbe in italiano", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
  assert.doesNotMatch(app, /(^|[^\w$.])t\(["']/, "usa t`testo` al posto di t(\"testo\")");
});
