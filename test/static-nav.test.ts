import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { siteSource } from "../scripts/site-modules.ts";

// Il menu e i link del piè di pagina esistono anche come HTML statico: il modulo del menu li
// riscrive, ma un crawler che non esegue JavaScript deve trovare le altre pagine.
const PAGES = [
  "index",
  "previsto-e-speso",
  "le-mie-tasse",
  "pensioni",
  "debito-pubblico",
  "ricchezza",
  "europa",
  "redditi",
  "regioni",
  "lavoro",
  "crescita",
  "pressione-fiscale",
  "catalogo"
];

function navTargets() {
  const block = siteSource().match(/(?:export )?const NAV_LINKS = \[([\s\S]*?)\];/);
  assert.ok(block, "NAV_LINKS non trovato nei moduli del sito");
  return [...block[1].matchAll(/href: "([^"]+)"/g)].map(match => match[1]);
}

test("ogni pagina pubblicata contiene il menu statico con le stesse mete di NAV_LINKS, in entrambe le lingue", async () => {
  const targets = navTargets();
  assert.ok(targets.length >= 5);
  for (const page of PAGES) {
    for (const lang of ["it", "en"]) {
      const file = lang === "it" ? `../public/${page}.html` : `../public/en/${page}.html`;
      const html = await readFile(new URL(file, import.meta.url), "utf8");
      const header = html.match(/<header class="site-header"[^>]*>([\s\S]*?)<\/header>/);
      assert.ok(header && header[1].includes("<nav"), `${file}: manca il menu statico nell'header`);
      for (const target of targets) {
        const href = lang === "it" ? target : target.startsWith("/#") ? `/en${target.slice(1)}` : `/en${target}`;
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

// Ogni pagina del registro è raggiungibile anche dalla home ("Le altre domande", copia statica
// della griglia che app.js riscrive) e sta nella sitemap in entrambe le lingue.
test("ogni pagina del registro sta nella griglia della home e nella sitemap, in entrambe le lingue", async () => {
  const pages = navTargets().filter(target => !target.startsWith("/#"));
  const home = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const homeEn = await readFile(new URL("../public/en/index.html", import.meta.url), "utf8");
  const sitemap = await readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  const grid = home.match(/<div class="next-grid">([\s\S]*?)<\/div>/)[1];
  const gridEn = homeEn.match(/<div class="next-grid">([\s\S]*?)<\/div>/)[1];
  for (const page of pages) {
    assert.ok(grid.includes(`href="${page}"`), `index.html: la griglia "Le altre domande" non linka ${page}`);
    assert.ok(gridEn.includes(`href="/en${page}"`), `en/index.html: la griglia non linka /en${page}`);
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it${page}</loc>`), `sitemap.xml: manca ${page}`);
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it/en${page}</loc>`), `sitemap.xml: manca /en${page}`);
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
