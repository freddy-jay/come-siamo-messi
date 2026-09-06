import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

// Il menu e i link del piè di pagina esistono anche come HTML statico: app.js li
// riscrive, ma un crawler che non esegue JavaScript deve trovare le altre pagine.
const PAGES = ["index", "previsto-e-speso", "le-mie-tasse", "pensioni", "debito-pubblico", "ricchezza", "catalogo", "europa"];

async function navTargets() {
  const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
  const block = app.match(/const NAV_LINKS = \[([\s\S]*?)\];/);
  assert.ok(block, "NAV_LINKS non trovato in app.js");
  return [...block[1].matchAll(/href: "([^"]+)"/g)].map(match => match[1]);
}

test("ogni pagina pubblicata contiene il menu statico con le stesse mete di NAV_LINKS, in entrambe le lingue", async () => {
  const targets = await navTargets();
  assert.ok(targets.length >= 5);
  for (const page of PAGES) {
    for (const lang of ["it", "en"]) {
      const file = lang === "it" ? `../public/${page}.html` : `../public/en/${page}.html`;
      const html = await readFile(new URL(file, import.meta.url), "utf8");
      const header = html.match(/<header class="site-header"[^>]*>([\s\S]*?)<\/header>/);
      assert.ok(header && header[1].includes("<nav"), `${file}: manca il menu statico nell'header`);
      for (const target of targets) {
        const href = lang === "it" ? target : (target.startsWith("/#") ? `/en${target.slice(1)}` : `/en${target}`);
        assert.ok(header[1].includes(`href="${href}"`), `${file}: manca il link statico a ${href}`);
      }
      const otherLang = lang === "it" ? 'hreflang="en"' : 'hreflang="it"';
      assert.ok(header[1].includes(otherLang), `${file}: manca il link statico all'altra lingua`);
      const footer = html.match(/<footer data-footer>([\s\S]*?)<\/footer>/);
      assert.ok(footer && footer[1].includes("data-static-links"), `${file}: mancano i link statici del piè di pagina`);
      assert.ok(footer[1].includes(lang === "it" ? 'href="/catalogo"' : 'href="/en/catalogo"'), `${file}: il piè di pagina statico deve linkare il catalogo`);
    }
  }
});

test("ogni pagina HTML carica Vercel Web Analytics", async () => {
  const publicDir = new URL("../public/", import.meta.url);
  const files = (await readdir(publicDir, { recursive: true })).filter(file => file.endsWith(".html"));

  for (const file of files) {
    const html = await readFile(new URL(file.replaceAll("\\", "/"), publicDir), "utf8");
    assert.match(html, /window\.va = window\.va \|\| function/, `${file}: manca la coda degli eventi Analytics`);
    assert.match(html, /<script defer src="\/_vercel\/insights\/script\.js"><\/script>/, `${file}: manca lo script Vercel Analytics`);
  }
});
