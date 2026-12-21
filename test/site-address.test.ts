import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { SITE_DOMAIN } from "../scripts/site.ts";

// L'indirizzo del sito si scrive una volta sola, in scripts/site.ts: codice, test, script e
// configurazione lo importano da lì (SITE_DOMAIN, SITE_ORIGIN). Questo test fallisce se il nome
// del dominio torna scritto a mano altrove, perché un indirizzo copiato trenta volte smette di
// essere vero in qualche copia quando cambia. Restano fuori i commenti (un esempio d'uso si copia e
// si incolla solo con l'indirizzo vero), i contenuti (public/: HTML, sitemap, llms.txt, robots.txt)
// e la documentazione, che lo citano per il lettore.
const root = new URL("../", import.meta.url);
const DOMAIN_NAME = SITE_DOMAIN.slice(0, SITE_DOMAIN.indexOf("."));
const ALLOWED: ReadonlySet<string> = new Set(["scripts/site.ts"]);
const CODE_DIRS = ["src", "scripts", "test", ".github/workflows"] as const;
const ROOT_FILES = ["server.ts", "eslint.config.js", "vercel.json", "package.json"] as const;
const CODE_FILE = /\.(?:ts|js|mjs|json|ya?ml)$/;
// Una riga che è solo commento: // e /* … */ nel codice, # negli YAML.
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*|#)/;

async function codeFiles(): Promise<string[]> {
  const nested = await Promise.all(
    CODE_DIRS.map(async dir =>
      (await readdir(new URL(`${dir}/`, root), { recursive: true })).map(file => `${dir}/${file.replaceAll("\\", "/")}`).filter(file => CODE_FILE.test(file))
    )
  );
  return [...ROOT_FILES, ...nested.flat()];
}

void test("il dominio del sito è scritto solo in scripts/site.ts", async () => {
  assert.ok(DOMAIN_NAME.length > 0, "SITE_DOMAIN senza punto");
  const files = await codeFiles();
  assert.ok(files.includes("test/site-address.test.ts"), "l'elenco dei file non comprende i test");
  const pattern = new RegExp(DOMAIN_NAME, "i");
  const offenders: string[] = [];
  for (const file of files) {
    if (ALLOWED.has(file)) continue;
    const lines = (await readFile(new URL(file, root), "utf8")).split("\n");
    lines.forEach((line, index) => {
      if (!COMMENT_LINE.test(line) && pattern.test(line)) offenders.push(`${file}:${index + 1}`);
    });
  }
  assert.deepEqual(offenders, [], "importa SITE_DOMAIN o SITE_ORIGIN da scripts/site.ts");
});
