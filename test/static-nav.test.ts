import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { siteSource } from "../scripts/site-modules.ts";
import { must } from "../src/site/errors.ts";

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
] as const;

function navTargets(): string[] {
  const block = /(?:export )?const NAV_LINKS = \[([\s\S]*?)\];/.exec(siteSource());
  assert.ok(block, "NAV_LINKS non trovato nei moduli del sito");
  const list = must(block[1], "NAV_LINKS non trovato nei moduli del sito");
  return [...list.matchAll(/href: "([^"]+)"/g)].map(entry => must(entry[1], "href in NAV_LINKS"));
}

void test("ogni pagina pubblicata contiene il menu statico con le stesse mete di NAV_LINKS, in entrambe le lingue", async () => {
  const targets = navTargets();
  assert.ok(targets.length >= 5);
  for (const page of PAGES) {
    for (const lang of ["it", "en"]) {
      const file = lang === "it" ? `../public/${page}.html` : `../public/en/${page}.html`;
      const html = await readFile(new URL(file, import.meta.url), "utf8");
      const header = /<header class="site-header"[^>]*>([\s\S]*?)<\/header>/.exec(html);
      assert.ok(header, `${file}: manca il menu statico nell'header`);
      const headerContent = must(header[1], `${file}: manca il menu statico nell'header`);
      assert.ok(headerContent.includes("<nav"), `${file}: manca il menu statico nell'header`);
      for (const target of targets) {
        const href = lang === "it" ? target : target.startsWith("/#") ? `/en${target.slice(1)}` : `/en${target}`;
        assert.ok(headerContent.includes(`href="${href}"`), `${file}: manca il link statico a ${href}`);
      }
      const otherLang = lang === "it" ? 'hreflang="en"' : 'hreflang="it"';
      assert.ok(headerContent.includes(otherLang), `${file}: manca il link statico all'altra lingua`);
      const footer = /<footer data-footer>([\s\S]*?)<\/footer>/.exec(html);
      assert.ok(footer, `${file}: mancano i link statici del piè di pagina`);
      const footerContent = must(footer[1], `${file}: mancano i link statici del piè di pagina`);
      assert.ok(footerContent.includes("data-static-links"), `${file}: mancano i link statici del piè di pagina`);
      assert.ok(
        footerContent.includes(lang === "it" ? 'href="/catalogo"' : 'href="/en/catalogo"'),
        `${file}: il piè di pagina statico deve linkare il catalogo`
      );
    }
  }
});

// Ogni pagina del registro è raggiungibile anche dalla home ("Le altre domande", copia statica
// della griglia che app.js riscrive) e sta nella sitemap in entrambe le lingue.
void test("ogni pagina del registro sta nella griglia della home e nella sitemap, in entrambe le lingue", async () => {
  const pages = navTargets().filter(target => !target.startsWith("/#"));
  const home = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const homeEn = await readFile(new URL("../public/en/index.html", import.meta.url), "utf8");
  const sitemap = await readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  const gridMatch = must(/<div class="next-grid">([\s\S]*?)<\/div>/.exec(home), "griglia next-grid in index.html");
  const grid = must(gridMatch[1], "griglia next-grid in index.html");
  const gridEnMatch = must(/<div class="next-grid">([\s\S]*?)<\/div>/.exec(homeEn), "griglia next-grid in en/index.html");
  const gridEn = must(gridEnMatch[1], "griglia next-grid in en/index.html");
  for (const page of pages) {
    assert.ok(grid.includes(`href="${page}"`), `index.html: la griglia "Le altre domande" non linka ${page}`);
    assert.ok(gridEn.includes(`href="/en${page}"`), `en/index.html: la griglia non linka /en${page}`);
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it${page}</loc>`), `sitemap.xml: manca ${page}`);
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it/en${page}</loc>`), `sitemap.xml: manca /en${page}`);
  }
});

void test("ogni pagina HTML carica Vercel Web Analytics", async () => {
  const publicDir = new URL("../public/", import.meta.url);
  const files = (await readdir(publicDir, { recursive: true })).filter(file => file.endsWith(".html"));

  for (const file of files) {
    const html = await readFile(new URL(file.replaceAll("\\", "/"), publicDir), "utf8");
    assert.match(html, /window\.va = window\.va \|\| function/, `${file}: manca la coda degli eventi Analytics`);
    assert.match(html, /<script defer src="\/_vercel\/insights\/script\.js"><\/script>/, `${file}: manca lo script Vercel Analytics`);
  }
});

// vercel.json ha trailingSlash: false: la home inglese è /en, e /en/ costa un redirect. Il selettore
// di lingua e localHref scrivono /en (e /en#ancora per le ancore della home), come le copie
// statiche del menu; nessun modulo e nessuna pagina scrive più "/en/" da solo.
void test("il selettore di lingua porta alla home inglese come /en, senza barra finale", async () => {
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true });
  const { otherLanguageHref, localHref } = await import("../src/site/app/i18n.ts");
  assert.equal(otherLanguageHref("/"), "/en");
  assert.equal(otherLanguageHref("/#conti"), "/en#conti");
  assert.equal(otherLanguageHref("/pensioni"), "/en/pensioni");
  assert.equal(localHref("/"), "/", "in italiano la home resta /");
  assert.doesNotMatch(siteSource(), /["'`]\/en\/["'`]/, 'un modulo del sito scrive ancora "/en/"');
  for (const page of PAGES)
    for (const file of [`../public/${page}.html`, `../public/en/${page}.html`])
      assert.doesNotMatch(
        await readFile(new URL(file, import.meta.url), "utf8"),
        /href="\/en\/(?:#[^"]*)?"/,
        `${file}: link alla home inglese con la barra finale`
      );
});
