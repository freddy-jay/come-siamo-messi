import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { siteSource } from "../scripts/site-modules.ts";
import { must } from "../src/site/errors.ts";
import { SITE_ORIGIN } from "../scripts/site.ts";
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
  "autovelox",
  "crescita",
  "pressione-fiscale",
  "viaggio-di-un-euro",
  "catalogo",
  "vocabolario",
  "disuguaglianza",
  "italia-in-numeri",
  "mappa-italia",
  "italiani-nel-mondo"
] as const;

function navTargets(): string[] {
  const block = /(?:export )?const NAV_LINKS = \[([\s\S]*?)\];/.exec(siteSource());
  assert.ok(block, "NAV_LINKS non trovato nei moduli del sito");
  const list = must(block[1], "NAV_LINKS non trovato nei moduli del sito");
  return [...list.matchAll(/href: "([^"]+)"/g)].map(entry => must(entry[1], "href in NAV_LINKS"));
}

function discoveryLinks(): readonly {
  readonly href: string;
  readonly group: string;
  readonly label: string;
  readonly question: string;
  readonly blurb: string;
}[] {
  const block = must(/export const NAV_LINKS = \[([\s\S]*?)\] as const/.exec(siteSource())?.[1], "NAV_LINKS nel sorgente");
  return [...block.matchAll(/href: "([^"]+)",\s*group: "([^"]+)",\s*label: t`([^`]+)`,\s*question: t`([^`]+)`,\s*blurb: t`([^`]+)`/g)].map(match => ({
    href: must(match[1], "destinazione"),
    group: must(match[2], "gruppo"),
    label: must(match[3], "etichetta"),
    question: must(match[4], "domanda"),
    blurb: must(match[5], "presentazione").replaceAll("\\u00a0", "\u00a0")
  }));
}

function decodedText(text: string): string {
  return text.replaceAll("&nbsp;", "\u00a0").replaceAll("&#39;", "'").replaceAll("&amp;", "&");
}

void test("le schede statiche di home e 404 promettono la domanda e la misura correnti del registro", async () => {
  const links = discoveryLinks();
  assert.equal(links.length, navTargets().length, "tutte le voci del registro hanno domanda e presentazione");
  for (const lang of ["it", "en"] as const) {
    for (const page of ["index", "404"]) {
      const path = `../public/${lang === "en" ? "en/" : ""}${page}.html`;
      const html = await readFile(new URL(path, import.meta.url), "utf8");
      const cards = [...html.matchAll(/<a href="([^"]+)"><span>([^<]*)<\/span><h3>([^<]*)<\/h3>(?:<p>([^<]*)<\/p>)?<\/a>/g)];
      const expected = links.filter(link => page === "404" || !link.href.startsWith("/#"));
      for (const link of expected) {
        const href = lang === "it" ? link.href : link.href.startsWith("/#") ? `/en${link.href.slice(1)}` : `/en${link.href}`;
        const card = must(
          cards.find(match => match[1] === href),
          `${path}: scheda ${href}`
        );
        const translated = (source: string): string => (lang === "it" ? source : must(EN[source], `traduzione: ${source}`));
        assert.equal(decodedText(must(card[2], "etichetta")), translated(link.label), `${path}: etichetta ${href}`);
        assert.equal(decodedText(must(card[3], "domanda")), translated(link.question), `${path}: domanda ${href}`);
        // La 404 serve a ripartire: le domande stanno nei gruppi del menu, senza la riga di presentazione
        // (14 dicembre 2026, revisione grafica: la pagina era lunga 4.400 px sul telefono).
        if (page === "404") {
          assert.equal(card[4], undefined, `${path}: ${href} senza presentazione`);
          const section = must(
            new RegExp(`<details class="page-detail" id="gruppo-${link.group}">([\\s\\S]*?)</details>`).exec(html)?.[1],
            `${path}: gruppo ${link.group}`
          );
          assert.ok(section.includes(`<a href="${href}">`), `${path}: ${href} nel gruppo ${link.group}`);
        }
      }
    }
  }
});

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

// Ogni pagina del registro sta nella sitemap in entrambe le lingue. La home A2 finisce con «Altre
// domande che puoi fare» (decisione del proprietario, 28 ottobre 2026): le domande del menu, tranne
// «I conti» che è la home stessa, «Previsto e speso» per prima perché è la domanda che segue.
void test("ogni pagina del registro sta nella sitemap, in entrambe le lingue, e la home finisce con le altre domande", async () => {
  const pages = navTargets().filter(target => !target.startsWith("/#"));
  const sitemap = await readFile(new URL("../public/sitemap.xml", import.meta.url), "utf8");
  for (const page of pages) {
    assert.ok(sitemap.includes(`<loc>${SITE_ORIGIN}${page}</loc>`), `sitemap.xml: manca ${page}`);
    assert.ok(sitemap.includes(`<loc>${SITE_ORIGIN}/en${page}</loc>`), `sitemap.xml: manca /en${page}`);
  }
  const expected = ["/previsto-e-speso", ...pages.filter(page => page !== "/previsto-e-speso")];
  for (const [file, prefix] of [
    ["../public/index.html", ""],
    ["../public/en/index.html", "/en"]
  ] as const) {
    const home = await readFile(new URL(file, import.meta.url), "utf8");
    const grid = must(/<section class="home-questions"[\s\S]*?<\/section>/.exec(home)?.[0], `${file}: «Altre domande che puoi fare»`);
    const hrefs = [...grid.matchAll(/<a href="([^"]+)">/g)].map(match => match[1]);
    assert.deepEqual(
      hrefs,
      expected.map(page => `${prefix}${page}`),
      `${file}: le altre domande sono quelle del menu, «Previsto e speso» per prima`
    );
  }
});

// «I conti» nel menu porta su #conti, dove la prima domanda della home è la sua, parola per parola. In
// inglese la sua traduzione.
void test("il conto della home si apre con la domanda del menu, in italiano e in inglese", async () => {
  const source = siteSource();
  const question = must(/href: "\/#conti",[\s\S]{0,120}?question: t`([^`]+)`/.exec(source)?.[1], "domanda di /#conti in NAV_LINKS");
  for (const [file, expected] of [
    ["../public/index.html", question],
    ["../public/en/index.html", must(EN[question], `traduzione di «${question}»`)]
  ] as const) {
    const html = await readFile(new URL(file, import.meta.url), "utf8");
    const section = must(/<section class="home-hero" id="conti">([\s\S]*?)<\/section>/.exec(html)?.[1], `${file}: la sezione #conti`);
    assert.equal(/<h2 id="da-finanziare-title">([^<]*)<\/h2>/.exec(section)?.[1], expected, `${file}: la prima domanda della home è quella del menu`);
    assert.match(section, /<b[^>]* data-lead="home-gap-value">[^<]*\d/, `${file}: sotto la domanda la cifra (scripts/build-leads.ts)`);
  }
});

// Il titolo della pagina è la domanda del menu, parola per parola, in tutte e due le lingue: chi
// arriva dal menu ritrova la domanda che ha scelto. Vale per le pagine passate alle schede con
// l'anatomia condivisa; le altre entrano nell'elenco quando passano anche loro.
const QUESTION_TITLES = ["/pensioni", "/debito-pubblico", "/ricchezza", "/disuguaglianza"] as const;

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

void test("dopo la risposta ogni pagina del menu collega una delle sue domande e una pagina affine nella stessa lingua", async () => {
  const pages = discoveryLinks().map(link => (link.href.startsWith("/#") ? "index" : link.href.slice(1)));
  for (const prefix of ["", "en/"]) {
    for (const page of pages) {
      const html = await readFile(new URL(`../public/${prefix}${page}.html`, import.meta.url), "utf8");
      const links = must(/<div class="reading-links" data-reading="([^"]+)">([\s\S]*?)<\/div>/.exec(html), page);
      assert.equal(links[1], page);
      const more = must(/<div class="reading-links is-related" data-reading="([^"]+)">([\s\S]*?)<\/div>/.exec(html), page);
      assert.equal(more[1], page);
      const actions = [...(links[0] + more[0]).matchAll(/<a href="([^"]+)"( data-tool)?>([^<]+)/g)];
      assert.equal(actions.length, 2);
      const tool = ["ricchezza", "redditi", "le-mie-tasse", "regioni", "comuni"].includes(page);
      assert.equal(Boolean(actions[0]?.[2]), tool, page);
      assert.ok(!actions[1]?.[2], page);
      for (const action of actions.slice(tool ? 1 : 0)) assert.match(must(action[3], page), /\?$/, page);
      const step = must(actions[0]?.[1], page);
      assert.ok(step.startsWith("#") && html.includes(`class="thread-step" id="${step.slice(1)}"`), page);
      const related = must(actions[1]?.[1], page).split("#")[0];
      assert.ok(
        pages.some(slug => slug !== page && related === `/${prefix}${slug}`),
        page
      );
      const answer = must(
        /<p class="phone-answer"><strong data-lead="([\w-]+)-phone-value">[^<>]+<\/strong> <span data-lead="\1-phone-context">[^<>]+<\/span><\/p>/.exec(html),
        page
      );
      const chart = html.indexOf('class="chart-panel"', answer.index);
      const source = must(/<span class="chart-source" data-lead="[\w-]+-chart-source">[^<]+<\/span>/.exec(html), page);
      assert.ok(answer.index < chart && chart < links.index && links.index < source.index && source.index < more.index, page);
      assert.ok(more.index < html.indexOf('class="question-thread"'), page);
      if (page === "index") {
        const strip = must(/<nav class="cover-stories"[\s\S]*?<\/nav>/.exec(html)?.[0], page);
        assert.deepEqual(
          [...strip.matchAll(/<a href="([^"]+)">/g)].map(match => match[1]),
          ["ricchezza", "debito-pubblico", "le-mie-tasse"].map(slug => `/${prefix}${slug}`)
        );
      }
    }
  }
});
