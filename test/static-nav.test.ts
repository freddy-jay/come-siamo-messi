import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { siteSource } from "../scripts/site-modules.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";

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
  "viaggio-di-un-euro",
  "catalogo",
  "vocabolario",
  "disuguaglianza",
  "in-un-grafico"
] as const;

function navTargets(): string[] {
  const block = /(?:export )?const NAV_LINKS = \[([\s\S]*?)\];/.exec(siteSource());
  assert.ok(block, "NAV_LINKS non trovato nei moduli del sito");
  const list = must(block[1], "NAV_LINKS non trovato nei moduli del sito");
  return [...list.matchAll(/href: "([^"]+)"/g)].map(entry => must(entry[1], "href in NAV_LINKS"));
}

// I link comuni che renderSiteFooter aggiunge in fondo al piè di pagina (catalogo, atlante, …),
// letti dal sorgente: la copia statica di ogni pagina li deve contenere tutti. Prima il test
// cercava solo il catalogo, e una pagina a cui mancava un link aggiunto più tardi al piè di pagina
// (il vocabolario) passava lo stesso.
function footerTargets(): string[] {
  const body = /export function renderSiteFooter\(\): void \{([\s\S]*?)\n\}\n/.exec(siteSource());
  assert.ok(body, "renderSiteFooter non trovato nei moduli del sito");
  const source = must(body[1], "corpo di renderSiteFooter");
  const tail = source.slice(source.indexOf('"beforeend"'));
  assert.ok(tail.startsWith('"beforeend"'), "renderSiteFooter non aggiunge più i link comuni in fondo al piè di pagina");
  return [...tail.matchAll(/localHref\("([^"]+)"\)/g)].map(entry => must(entry[1], "href del piè di pagina"));
}

void test("ogni pagina pubblicata contiene il menu statico con le stesse mete di NAV_LINKS, in entrambe le lingue", async () => {
  const targets = navTargets();
  const footerLinks = footerTargets();
  assert.ok(footerLinks.includes("/catalogo"), `link comuni del piè di pagina: ${footerLinks.join(", ")}`);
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
      for (const target of footerLinks) {
        const href = lang === "it" ? target : `/en${target}`;
        assert.ok(footerContent.includes(`href="${href}"`), `${file}: il piè di pagina statico non linka ${href}, che renderSiteFooter scrive`);
      }
    }
  }
});

// Ogni pagina del registro sta nella sitemap in entrambe le lingue. Dalla home la raggiungono il
// menu statico (controllato qui sopra, anche per index.html) e, con JavaScript, l'elenco
// completo del piè di pagina. La home non ha più la griglia «Le altre domande»: era una terza
// lista delle stesse pagine, dopo il carosello e prima del piè di pagina che le elenca tutte.
void test("ogni pagina del registro sta nella sitemap, in entrambe le lingue, e la home non ripete l'elenco delle pagine", async () => {
  const pages = navTargets().filter(target => !target.startsWith("/#"));
  const sitemap = await readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  for (const page of pages) {
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it${page}</loc>`), `sitemap.xml: manca ${page}`);
    assert.ok(sitemap.includes(`<loc>https://www.comesiamomessi.it/en${page}</loc>`), `sitemap.xml: manca /en${page}`);
  }
  for (const file of ["../public/index.html", "../public/en/index.html"]) {
    const home = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(home, /class="next-grid"/, `${file}: le pagine le elencano il menu e il piè di pagina, non una griglia in più`);
  }
});

// Il conto dello Stato in home si apre con la domanda di «I conti» nel menu, parola per parola:
// chi tocca «I conti» arriva su #conti e ritrova la domanda che ha scelto. In inglese la sua
// traduzione.
void test("il conto della home si apre con la domanda del menu, in italiano e in inglese", async () => {
  const source = siteSource();
  const question = must(/href: "\/#conti",[\s\S]{0,120}?question: t`([^`]+)`/.exec(source)?.[1], "domanda di /#conti in NAV_LINKS");
  for (const [file, expected] of [
    ["../public/index.html", question],
    ["../public/en/index.html", must(EN[question], `traduzione di «${question}»`)]
  ] as const) {
    const html = await readFile(new URL(file, import.meta.url), "utf8");
    const head = must(/<div class="account-head">([\s\S]*?)<\/div>/.exec(html)?.[1], `${file}: .account-head nel conto`);
    assert.equal(/<h2>([^<]*)<\/h2>/.exec(head)?.[1], expected, `${file}: il titolo del conto è la domanda del menu`);
    assert.match(
      head,
      /<p class="playground-answer account-answer" data-account-answer><span data-lead="account-card-label">[^<]*\d[^<]*<\/span><b data-lead="account-card-value">[^<]*\d/,
      `${file}: sotto la domanda la risposta con la cifra (scripts/build-leads.ts), che app.js riscrive`
    );
    assert.ok(html.indexOf('class="account-head"') < html.indexOf('id="account-year"'), `${file}: la risposta viene prima dell'anno e della rivalutazione`);
  }
});

// Il titolo della pagina è la domanda del menu, parola per parola, in tutte e due le lingue: chi
// arriva dal menu ritrova la domanda che ha scelto. Vale per le pagine passate alle schede con
// l'anatomia condivisa; le altre entrano nell'elenco quando passano anche loro.
const QUESTION_TITLES = ["/pensioni", "/debito-pubblico", "/ricchezza", "/disuguaglianza", "/in-un-grafico"] as const;

void test("il titolo delle pagine con le schede nuove è la domanda del menu, in italiano e in inglese", async () => {
  const block = /(?:export )?const NAV_LINKS = \[([\s\S]*?)\];/.exec(siteSource());
  const links = must(block?.[1], "NAV_LINKS non trovato nei moduli del sito");
  for (const href of QUESTION_TITLES) {
    const question = must(new RegExp(`href: "${href}",[\\s\\S]{0,160}?question: t\`([^\`]+)\``).exec(links)?.[1], `domanda di ${href} in NAV_LINKS`);
    const italian = await readFile(new URL(`../public${href}.html`, import.meta.url), "utf8");
    const english = await readFile(new URL(`../public/en${href}.html`, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(italian)?.[1], question, `public${href}.html: il titolo è la domanda del menu`);
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(english)?.[1], EN[question], `public/en${href}.html: il titolo è la traduzione della domanda del menu`);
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
