import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { START } from "../src/site/page-start.ts";

// Una pagina parte dal suo selettore: se l'id sta anche in un'altra pagina, quella fa partire il modulo
// sbagliato e resta senza dati (23 dicembre 2026: #paesi stava in sette pagine).
void test("ogni id che fa partire una pagina sta in una pagina sola", async () => {
  const folder = new URL("../public/", import.meta.url);
  const names = (await readdir(folder)).filter(name => name.endsWith(".html"));
  const pages = await Promise.all(names.map(async name => ({ name, html: await readFile(new URL(name, folder), "utf8") })));
  for (const [key, { selector }] of Object.entries(START)) {
    if (selector === null || !/^#[\w-]+$/.test(selector)) continue;
    const found = pages.filter(({ html }) => html.includes(`id="${selector.slice(1)}"`)).map(({ name }) => name);
    assert.equal(found.length, 1, `${key} (${selector}): ${found.join(", ")}`);
  }
});
