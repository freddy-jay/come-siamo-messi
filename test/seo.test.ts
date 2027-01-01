import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { DATASET_PAGES, withBreadcrumb, withDataset } from "../scripts/build-datasets.ts";
import { SITE_ORIGIN } from "../scripts/site.ts";
import { LEADS, LEAD_CONTENTS, leadContext } from "../scripts/build-leads.ts";
import { latestMedianRow, wealthHead } from "../src/site/wealth-model.ts";
import { thresholdCounts } from "../src/site/income-thresholds.ts";
import { isIrpefSnapshot, isWealthSnapshot } from "../src/site/types.ts";

// Quello che Google legge di ogni pagina oltre all'indicizzazione (indexing.test.ts) e al JSON-LD
// (structured-data.test.ts): un titolo e una descrizione propri per pagina e per lingua, uguali
// nell'anteprima og:*, e nessun link interno verso una pagina o un'ancora che non esiste.
// La lunghezza ottimale di titolo e descrizione non è una regola qui: si decide sui dati di
// Search Console (clic per impressioni), non a occhio.
const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

async function publishedFiles(): Promise<ReadonlySet<string>> {
  const parsed: unknown = JSON.parse(await readText("site-assets.json"));
  assert.ok(Array.isArray(parsed), "site-assets.json deve essere un elenco");
  return new Set(parsed.filter((entry): entry is string => typeof entry === "string"));
}

function isIndexable(html: string): boolean {
  return !/<meta name="robots" content="[^"]*noindex/.test(html);
}

function first(html: string, pattern: RegExp): string | null {
  return pattern.exec(html)?.[1] ?? null;
}

export function headOf(html: string): {
  readonly title: string | null;
  readonly description: string | null;
  readonly ogTitle: string | null;
  readonly ogDescription: string | null;
} {
  return {
    title: first(html, /<title[^>]*>([^<]*)<\/title>/),
    description: first(html, /<meta name="description"[^>]* content="([^"]*)"/),
    ogTitle: first(html, /<meta property="og:title"[^>]* content="([^"]*)"/),
    ogDescription: first(html, /<meta property="og:description"[^>]* content="([^"]*)"/)
  };
}

export function idsOf(html: string): ReadonlySet<string> {
  return new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(entry => must(entry[1], "id")));
}

// /pensioni -> pensioni.html; / -> index.html; /en -> en/index.html; /data/x.json -> data/x.json.
export function targetFile(path: string, files: ReadonlySet<string>): string | null {
  const bare = path.replace(/^\//, "");
  const candidates = bare === "" ? ["index.html"] : [bare, `${bare}.html`, `${bare}/index.html`];
  return candidates.find(candidate => files.has(candidate)) ?? null;
}

// I link interni di una pagina che non portano a un file pubblicato o a un'ancora esistente.
export function brokenLinks(page: string, html: string, files: ReadonlySet<string>, idsByPage: ReadonlyMap<string, ReadonlySet<string>>): string[] {
  const broken: string[] = [];
  for (const entry of html.matchAll(/href="([/#][^"]*)"/g)) {
    const href = must(entry[1], "href");
    const [beforeHash = "", fragment = ""] = href.split("#", 2);
    const path = beforeHash.split("?", 1)[0] ?? "";
    const target = path === "" ? page : targetFile(path, files);
    if (target === null) {
      broken.push(`${href}: nessun file pubblicato`);
      continue;
    }
    if (fragment !== "" && target.endsWith(".html") && !(idsByPage.get(target)?.has(fragment) ?? false)) {
      broken.push(`${href}: nessun id="${fragment}" in ${target}`);
    }
  }
  return broken;
}

void test("targetFile risolve le forme pulite degli URL e rifiuta quelle che non esistono", () => {
  const files = new Set(["index.html", "en/index.html", "pensioni.html", "data/debt.json"]);
  assert.equal(targetFile("/", files), "index.html");
  assert.equal(targetFile("/en", files), "en/index.html");
  assert.equal(targetFile("/pensioni", files), "pensioni.html");
  assert.equal(targetFile("/data/debt.json", files), "data/debt.json");
  assert.equal(targetFile("/pensione", files), null);
});

void test("brokenLinks trova una pagina mancante e un'ancora che non esiste", () => {
  const files = new Set(["index.html", "pensioni.html"]);
  const ids = new Map([
    ["index.html", new Set(["conti"])],
    ["pensioni.html", new Set(["storia"])]
  ]);
  const html = '<a href="/pensioni#storia"></a><a href="/pensioni#manca"></a><a href="/debito"></a><a href="#conti"></a><a href="#altro"></a>';
  assert.deepEqual(brokenLinks("index.html", html, files, ids), [
    '/pensioni#manca: nessun id="manca" in pensioni.html',
    "/debito: nessun file pubblicato",
    '#altro: nessun id="altro" in index.html'
  ]);
});

void test("ogni pagina indicizzabile ha titolo e descrizione propri per lingua, uguali nell'anteprima og", async () => {
  const files = await publishedFiles();
  const seen = new Map<string, string>();
  let indexable = 0;
  for (const page of [...files].filter(file => file.endsWith(".html"))) {
    const html = await readText(`public/${page}`);
    if (!isIndexable(html)) continue;
    indexable += 1;
    const head = headOf(html);
    const title = must(head.title, `${page}: manca il titolo`);
    const description = must(head.description, `${page}: manca la meta description`);
    assert.ok(title.length >= 20, `${page}: titolo di ${String(title.length)} caratteri, troppo corto per dire di che cosa parla`);
    assert.ok(description.length >= 70, `${page}: descrizione di ${String(description.length)} caratteri, troppo corta per un risultato di ricerca`);
    assert.equal(head.ogTitle, title, `${page}: og:title deve essere il titolo`);
    assert.equal(head.ogDescription, description, `${page}: og:description deve essere la meta description`);
    const language = page.startsWith("en/") ? "en" : "it";
    for (const [kind, text] of [
      ["titolo", title],
      ["descrizione", description]
    ] as const) {
      const key = `${language}|${kind}|${text}`;
      const other = seen.get(key);
      assert.equal(other, undefined, `${page}: stesso ${kind} di ${String(other)}`);
      seen.set(key, page);
    }
  }
  assert.ok(indexable >= 30, `solo ${String(indexable)} pagine indicizzabili: l'elenco delle pagine non è stato letto tutto`);
});

void test("nessun link interno porta a una pagina o a un'ancora che non esiste", async () => {
  const files = await publishedFiles();
  const pages = [...files].filter(file => file.endsWith(".html"));
  const htmlByPage = new Map(await Promise.all(pages.map(async page => [page, await readText(`public/${page}`)] as const)));
  const idsByPage = new Map([...htmlByPage].map(([page, html]) => [page, idsOf(html)] as const));
  for (const [page, html] of htmlByPage) {
    assert.deepEqual(brokenLinks(page, html, files, idsByPage), [], `${page}: link interni rotti`);
  }
});

void test("le anteprime delle pagine più lette riprendono le cifre dei rispettivi grafici", () => {
  for (const lang of ["it", "en"] as const) {
    const context = leadContext(lang);
    const lead = (name: string): string => must(LEADS[name]?.(context), name);
    const description = (page: string): string => must(LEAD_CONTENTS[`${page}-head-description`]?.(context), page);
    // La home risponde a chi cerca il nome del sito: il titolo apre con il nome, poi dice che cosa c'è.
    assert.ok(lead("home-head-title").startsWith(lang === "it" ? "Come siamo messi?" : "How are we doing?"));
    assert.ok(description("labour").includes(lead("labour-annual-year")));
    assert.ok(description("wealth").includes(lead("wealth-median-value")));
    assert.ok(description("labour").includes(lead("labour-level-it-value")));
    // Quante persone lavorano, con l'età: lo stesso numero nel titolo e nella descrizione, che dice l'anno.
    const workers = must(/\d+[.,]\d\u00a0mil\w+/.exec(lead("labour-head-title"))?.[0], "milioni di persone nel titolo");
    assert.ok(description("labour").includes(workers));
    for (const text of [lead("labour-head-title"), description("labour")]) assert.match(text, lang === "it" ? /fra 15 e 64 anni/ : /aged 15 to 64/);
    assert.ok(description("debt").includes(lead("debt-interest-value")));
    assert.ok(description("debt").includes(lead("debt-owner-preview")));
    assert.ok(description("debt").includes(lead("debt-owner-share")));
    assert.equal(lead("debt-owner-share"), lead("debt-holder-1-value").split(" · ")[0]);
    assert.ok(lead("debt-owner-preview").includes(lead("debt-holder-1-name")));
    assert.ok(description("sd").startsWith(lead("sd-lead")));
    assert.ok(description("wealth").includes(lead("wealth-median-value")));
    assert.ok(lead("savings-head-title").includes(lead("savings-deposits-all")));
    const savings = description("savings");
    assert.ok(savings.includes(lead("savings-group-b50-deposits")));
    assert.ok(savings.includes(lead("savings-group-d10-deposits")));
    assert.equal(savings.match(/€/g)?.length, 2, `${lang}: i due depositi sono citati una sola volta`);
  }
});

// Google taglia un titolo intorno ai 600 pixel, una sessantina di caratteri: la cifra che risponde deve
// finire prima, o nel risultato resta il tema senza il fatto. La home apre con il nome del sito.
void test("il titolo di ricerca di ogni pagina di dati dà la sua cifra prima del taglio di Google", () => {
  for (const lang of ["it", "en"] as const) {
    const context = leadContext(lang);
    const titles = Object.keys(LEADS).filter(name => name.endsWith("-head-title") && name !== "home-head-title" && name !== "sd-head-title");
    assert.ok(titles.length >= 14, `solo ${String(titles.length)} titoli trovati`);
    for (const name of titles) {
      const title = must(LEADS[name]?.(context), name);
      const end = /\d[\d.,]*(?:\u00a0(?:€|mld\u00a0€|mld)|%|bn)?/.exec(title);
      assert.ok(end !== null, `${lang} ${name}: «${title}» non dà nessuna cifra`);
      assert.ok(end.index + end[0].length <= 58, `${lang} ${name}: in «${title}» la cifra arriva troppo tardi`);
    }
  }
});

void test("se manca la media, il risultato di ricerca della ricchezza mantiene solo la mediana dello stesso periodo", async () => {
  const data: unknown = JSON.parse(await readText("public/data/wealth.json"));
  assert.ok(isWealthSnapshot(data));
  const row = must(latestMedianRow(data), "nessuna mediana");
  const partial = { ...data, series: [{ ...row, meanWealth: null }] };
  for (const lang of ["it", "en"] as const) {
    const { t, locale } = leadContext(lang);
    const head = must(wealthHead(t, locale, partial), "anteprima assente");
    assert.ok(head.description.includes(String(row.year)));
    assert.match(head.description, /\bmedian[ao]?\b/i);
    assert.doesNotMatch(`${head.title} ${head.description}`, /\b(medio|media|mean|average)\b/i);
    assert.equal(wealthHead(t, locale, { ...data, series: [] }), null);
  }
});

void test("la quota del 10% più ricco e la mediana stanno nello stesso risultato solo se sono dello stesso periodo", async () => {
  const data: unknown = JSON.parse(await readText("public/data/wealth.json"));
  assert.ok(isWealthSnapshot(data));
  const row = must(latestMedianRow(data), "nessuna mediana");
  const { t, locale } = leadContext("it");
  const share = must(LEADS["wealth-top-value"]?.(leadContext("it")), "quota").replace("\u00a0€", "%");
  const together = must(wealthHead(t, locale, data), "anteprima assente");
  assert.ok(together.description.includes(share));
  // Il titolo dà la media e la mediana insieme: la media da sola fa sembrare ricca la famiglia di mezzo.
  const median = must(LEADS["wealth-median-value"]?.(leadContext("it")), "mediana");
  assert.match(together.title, /^Ricchezza famiglie italiane: media [\d.]+\u00a0€, mediana [\d.]+\u00a0€$/);
  assert.ok(together.title.endsWith(median));
  const older = { ...row, year: row.year - 1 };
  const apart = must(wealthHead(t, locale, { ...data, series: [older, { ...row, top10Share: null }] }), "anteprima assente");
  assert.ok(!apart.title.includes("%") && !apart.description.includes("10%"), "la quota di un altro anno resta fuori");
  assert.ok(apart.title.includes(median));
});

void test("la descrizione di /redditi dà la quota della soglia dei 50.000 euro, la stessa della scheda", async () => {
  const data: unknown = JSON.parse(await readText("public/data/irpef.json"));
  assert.ok(isIrpefSnapshot(data));
  const answer = must(
    thresholdCounts(data)?.find(row => row.threshold === 50_000),
    "soglia dei 50.000 euro"
  );
  for (const [page, comma] of [
    ["redditi", ","],
    ["en/redditi", "."]
  ] as const) {
    const description = must(headOf(await readText(`public/${page}.html`)).description, "descrizione");
    assert.ok(description.includes(`: ${answer.share.toFixed(1).replace(".", comma)} `), `${page}: ${description}`);
  }
});

void test("ogni pagina di dati dichiara un Dataset aggiornato, con fonti e file che esistono", async () => {
  const files = await publishedFiles();
  for (const [stem, entry] of Object.entries(DATASET_PAGES)) {
    for (const page of [`${stem}.html`, `en/${stem}.html`]) {
      const html = await readText(`public/${page}`);
      assert.equal(withDataset(page, html, entry), html, `${page}: il Dataset non è aggiornato, esegui npm run build:leads`);
      assert.equal(withBreadcrumb(page, html), html, `${page}: il percorso non è aggiornato, esegui npm run build:leads`);
      const block = must(/<script type="application\/ld\+json" data-dataset>([^<]*)<\/script>/.exec(html)?.[1], `${page}: manca il Dataset`);
      const parsed: unknown = JSON.parse(block);
      assert.ok(typeof parsed === "object" && parsed !== null, `${page}: il Dataset non è un oggetto`);
      const description = "description" in parsed ? parsed.description : null;
      assert.ok(
        typeof description === "string" && description.length >= 50 && description.length <= 5000,
        `${page}: Google vuole una descrizione fra 50 e 5.000 caratteri`
      );
      // Search Console segnalava «Campo mancante "license"»: il campo porta alle condizioni di
      // riuso fonte per fonte, nella sezione delle note legali della stessa lingua.
      const license = "license" in parsed ? parsed.license : null;
      const notes = page.startsWith("en/") ? "en/note-legali.html" : "note-legali.html";
      assert.equal(license, `${SITE_ORIGIN}/${notes.replace(/\.html$/, "")}#licenze`, `${page}: license deve puntare alle condizioni di riuso`);
      assert.match(await readText(`public/${notes}`), /id="licenze"/, `${notes}: manca l'ancora #licenze`);
      assert.ok(entry.sources.length > 0, `${stem}: nessuna fonte dichiarata`);
      for (const file of entry.files) assert.ok(files.has(`data/${file}`), `${stem}: data/${file} non è pubblicato`);
    }
  }
});
