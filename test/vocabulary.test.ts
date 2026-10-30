import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { readSiteModule, siteModules, siteSource } from "../scripts/site-modules.ts";
import { revenueCollectionTotals } from "../src/site/budget-totals.ts";
import { must } from "../src/site/errors.ts";
import { GLOSSARY_IDS, glossaryHref } from "../src/site/glossary.ts";
import { EN } from "../src/site/i18n/en.ts";
import { estimateIrpef } from "../src/site/irpef.ts";
import { numberFormat } from "../src/site/text.ts";
import { isExecutionSnapshot, isInflationSnapshot, isWealthSnapshot } from "../src/site/types.ts";
import type { ExecutionSnapshot, InflationSnapshot, Translate, WealthSnapshot } from "../src/site/types.ts";

// Il vocabolario è il secondo livello delle glosse: ogni parola ha due righe, una fonte
// ufficiale e le pagine dove la si incontra, e ogni glossa in linea che porta qui deve trovare
// la sua ancora. Questi controlli tengono insieme il registro (src/site/vocabolario.ts), le
// ancore (src/site/glossary.ts) e i collegamenti scritti nelle pagine e nei moduli.

// vocabolario.ts usa numberArticle e localHref del sito, che all'import leggono <html lang>:
// il modulo si carica dopo un document finto con la lingua della pagina italiana, come fa
// income-page.test.ts. Un file di test gira in un processo suo, quindi il finto non esce da qui.
Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true, writable: true, enumerable: true });
const { collectionExample, glossaryDefinition, glossaryEntries, glossaryGroups, inflationExample, irpefExample, medianExample, vocabularyCount } =
  await import("../src/site/vocabolario.ts");

const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

// Lo stesso t`…` di app.js: in inglese cerca la chiave in en.ts, in italiano è l'identità.
function makeT(lang: "it" | "en"): Translate {
  return (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = lang === "en" ? (EN[key] ?? key) : key;
    return template.replace(/\{(\d+)\}/g, (_: string, index: string) => {
      const value: unknown = values[Number(index)] ?? "";
      return String(value);
    });
  };
}

const it = makeT("it");
const en = makeT("en");

// Le fonti ammesse per una definizione: gli enti ufficiali che il sito dichiara, più la legge
// di contabilità su Normattiva e l'Agenzia delle Entrate per gli scaglioni IRPEF.
const OFFICIAL_HOSTS: readonly RegExp[] = [
  /(^|\.)rgs\.mef\.gov\.it$/,
  /(^|\.)normattiva\.it$/,
  /(^|\.)agenziaentrate\.gov\.it$/,
  /(^|\.)ec\.europa\.eu$/,
  /(^|\.)istat\.it$/,
  /(^|\.)bancaditalia\.it$/,
  /(^|\.)politichecoesione\.governo\.it$/
];

function navTargets(): string[] {
  const block = /(?:export )?const NAV_LINKS = \[([\s\S]*?)\];/.exec(siteSource());
  assert.ok(block, "NAV_LINKS non trovato nei moduli del sito");
  return [...must(block[1], "NAV_LINKS").matchAll(/href: "([^"]+)"/g)].map(entry => must(entry[1], "href in NAV_LINKS"));
}

async function snapshot<T>(name: string, guard: (value: unknown) => value is T): Promise<T> {
  const parsed: unknown = JSON.parse(await readText(`public/data/${name}`));
  assert.ok(guard(parsed), `public/data/${name} non ha la forma attesa`);
  return parsed;
}

async function htmlPages(): Promise<string[]> {
  return (await readdir(new URL("public/", root), { recursive: true })).map(file => file.replaceAll("\\", "/")).filter(file => file.endsWith(".html"));
}

void test("ogni parola del vocabolario ha la definizione in due frasi, una fonte ufficiale e almeno una pagina del sito", () => {
  const entries = glossaryEntries(it, "it-IT");
  assert.deepEqual(
    entries.map(entry => entry.id),
    [...GLOSSARY_IDS],
    "le voci seguono l'ordine di GLOSSARY_IDS, che è l'ordine della pagina"
  );
  const pages = new Set(navTargets());
  for (const entry of entries) {
    assert.ok(entry.term.trim().length > 0, `${entry.id}: manca il nome`);
    assert.ok(entry.official.trim().length > 0, `${entry.id}: manca il nome usato dalle fonti`);
    const definition = entry.definition.trim();
    assert.ok(definition.length >= 60, `${entry.id}: la definizione è troppo corta per dire qualcosa`);
    assert.ok(definition.length <= 260, `${entry.id}: ${definition.length} caratteri, oltre le due righe promesse`);
    const sentences = definition.split(/[.!?](?:\s|$)/).filter(part => part.trim().length > 0);
    assert.ok(sentences.length <= 2, `${entry.id}: ${sentences.length} frasi, la definizione ne ha al massimo due`);
    assert.doesNotMatch(definition, /[—–]/, `${entry.id}: niente trattini lunghi`);
    const source = new URL(entry.source.url);
    assert.equal(source.protocol, "https:", `${entry.id}: la fonte va citata in https`);
    assert.ok(
      OFFICIAL_HOSTS.some(host => host.test(source.hostname)),
      `${entry.id}: ${source.hostname} non è una fonte ufficiale dichiarata`
    );
    assert.ok(entry.pages.length > 0, `${entry.id}: manca la pagina dove la parola si incontra`);
    for (const page of entry.pages) assert.ok(pages.has(page), `${entry.id}: ${page} non è una pagina del registro NAV_LINKS`);
  }
});

void test("i gruppi seguono l'ordine di lettura e le parole di un gruppo stanno una accanto all'altra", () => {
  const groups = glossaryGroups(it).map(group => group.id);
  assert.deepEqual(groups, ["bilancio", "tasse", "debito", "famiglie"]);
  const order = glossaryEntries(it, "it-IT").map(entry => groups.indexOf(entry.group));
  assert.ok(!order.includes(-1), "ogni voce appartiene a uno dei quattro gruppi");
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "l'indice e la pagina mostrano i gruppi in fila: una parola fuori posto spezzerebbe il suo gruppo"
  );
});

void test("gli esempi da toccare sono quattro, uno per snapshot che regge una scena onesta", () => {
  const examples = Object.fromEntries(glossaryEntries(it, "it-IT").flatMap(entry => (entry.example === null ? [] : [[entry.id, entry.example]])));
  assert.deepEqual(examples, { versato: "collection", irpef: "irpef", inflazione: "inflation", mediana: "median" });
});

void test("ogni collegamento al vocabolario, nei moduli e nelle pagine statiche, porta a una parola che esiste", async () => {
  const ids = new Set<string>(GLOSSARY_IDS);
  let links = 0;
  for (const file of siteModules()) {
    const source = readSiteModule(file);
    for (const match of source.matchAll(/glossary(?:Link|Href)\(\s*"([^"]+)"/g)) {
      links += 1;
      assert.ok(ids.has(must(match[1], "ancora")), `src/site/${file}: il link porta a #${match[1] ?? ""}, che non è una parola del vocabolario`);
    }
    for (const match of source.matchAll(/\/vocabolario#([\w-]+)/g)) {
      assert.ok(ids.has(must(match[1], "ancora")), `src/site/${file}: /vocabolario#${match[1] ?? ""} non esiste`);
    }
  }
  for (const page of await htmlPages()) {
    const html = await readText(`public/${page}`);
    for (const match of html.matchAll(/href="(\/en)?\/vocabolario#([\w-]+)"/g)) {
      links += 1;
      assert.ok(ids.has(must(match[2], "ancora")), `public/${page}: #${match[2] ?? ""} non è una parola del vocabolario`);
      assert.equal(Boolean(match[1]), page.startsWith("en/"), `public/${page}: il link al vocabolario va nella lingua della pagina`);
    }
  }
  assert.ok(links >= 15, `solo ${links} collegamenti al vocabolario: le glosse in linea hanno smesso di portare qui?`);
  assert.equal(glossaryHref("mediana", "it-IT"), "/vocabolario#mediana");
  assert.equal(glossaryHref("mediana", "en-GB"), "/en/vocabolario#mediana");
});

// Le glosse che la pagina promette di collegare: se una sparisce, il vocabolario resta un
// posto a cui non porta nessuno. Ogni pagina italiana ha il suo clone inglese con lo stesso link.
void test("le glosse delle pagine principali portano alla loro parola, in italiano e in inglese", async () => {
  const modules: readonly (readonly [string, string])[] = [
    ["app/home.ts", "previsione-definitiva"],
    ["app/home.ts", "saldo-netto-da-finanziare"]
    // Con #40 la definizione del residuo fiscale non la scrive più regioni.ts: è statica in
    // regioni.html (e nel clone inglese), e la riga di regioni.html qui sotto la controlla.
  ];
  for (const [file, id] of modules) {
    assert.ok(readSiteModule(file).includes(`glossaryLink("${id}"`), `src/site/${file}: manca il collegamento a #${id}`);
  }
  const pages: readonly (readonly [string, string])[] = [
    ["index.html", "previsione-definitiva"],
    ["index.html", "rivalutato-a-oggi"],
    // DA DECIDERE PRIMA DEL MERGE DI #33 (anteprima di integrazione del 30 settembre 2026):
    // pensioni.html, debito-pubblico.html e ricchezza.html collegavano «Rivalutato a oggi» nella
    // nota «Come vengono rivalutati gli euro», che #35 e #39 hanno tolto (le schede hanno
    // l'interruttore «In euro di oggi»). Sulle tre pagine non resta un testo che nomini la
    // rivalutazione: la glossa va ridata nell'anatomia delle schede, o la promessa va tolta.
    ["regioni.html", "residuo-fiscale"],
    // /ricchezza sul modello A2: patrimonio netto, mediana e media sono glossati nell'apertura e nella
    // prima domanda, nell'HTML.
    ["ricchezza.html", "ricchezza-netta"],
    ["ricchezza.html", "mediana"],
    ["ricchezza.html", "media"],
    // La glossa della pressione fiscale sta, in una riga, nell'apertura della pagina, con il PIL
    // (/pressione-fiscale sul modello A2 dal 29 ottobre 2026). Su
    // /crescita il PIL è glossato fra parentesi nella frase d'apertura, alla prima volta.
    ["pressione-fiscale.html", "pressione-fiscale"],
    ["pressione-fiscale.html", "pil"],
    // /le-mie-tasse sul modello A2: le classi MEF non sono gli scaglioni di legge, e la parola porta
    // alla sua voce.
    ["le-mie-tasse.html", "scaglione"],
    // /previsto-e-speso sul modello A2: le glosse stanno nell'apertura e nei dettagli delle domande.
    ["previsto-e-speso.html", "previsione-definitiva"],
    ["previsto-e-speso.html", "impegno"],
    ["previsto-e-speso.html", "pagato"],
    ["previsto-e-speso.html", "accertato"],
    ["previsto-e-speso.html", "riscosso"],
    ["previsto-e-speso.html", "versato"]
  ];
  for (const [page, id] of pages) {
    assert.ok((await readText(`public/${page}`)).includes(`href="/vocabolario#${id}"`), `public/${page}: manca il collegamento a #${id}`);
    assert.ok((await readText(`public/en/${page}`)).includes(`href="/en/vocabolario#${id}"`), `public/en/${page}: manca il collegamento a #${id}`);
  }
});

// Il modello A2 (consegna «Vocabolario»): la risposta d'apertura è una parola, «accertato», spiegata in
// tre domande; la frase sotto conta le parole e gli esempi del registro, e la prima domanda ripete la
// definizione della voce, scritta dalla stessa funzione.
void test("l'apertura: la frase su «accertato», i conteggi del registro, la definizione della voce e tre domande", async () => {
  for (const [lang, t, locale, page] of [
    ["it", it, "it-IT", "public/vocabolario.html"],
    ["en", en, "en-GB", "public/en/vocabolario.html"]
  ] as const) {
    const html = await readText(page);
    const entries = glossaryEntries(t, locale);
    const count = vocabularyCount(t, entries);
    assert.ok(html.includes(`<p class="home-source" data-vocabulary-count>${count}</p>`), `${lang}: la frase con i conteggi non è quella del registro`);
    assert.match(count, lang === "it" ? /tutte le 23 parole/ : /all 23 public-accounts words/);
    assert.match(count, lang === "it" ? /Per 4 c’è anche un esempio/ : /For 4 of them/);
    assert.ok(
      html.includes(`<small data-vocabulary-definition="accertato">${glossaryDefinition(t, locale, "accertato")}</small>`),
      `${lang}: la prima domanda ripete la definizione della voce «accertato»`
    );
    assert.match(html, /<b data-vocabulary-lead>[^<]*(Accertato|Accertato”)/, `${lang}: la risposta d'apertura parla di «accertato»`);
    const questions = [...html.matchAll(/<p class="thread-question">([^<]+)<\/p>/g)].map(match => match[1]);
    assert.deepEqual(
      questions,
      lang === "it" ? ["Domanda 1 di 3", "Domanda 2 di 3", "Domanda 3 di 3"] : ["Question 1 of 3", "Question 2 of 3", "Question 3 of 3"]
    );
    assert.equal((html.match(/<h1[ >]/g) ?? []).length, 1, `${lang}: un h1 solo`);
    assert.equal((html.match(/class="analysis-card-dark/g) ?? []).length, 0, `${lang}: nessuna scheda scura, non c'è una serie da spezzare`);
    // L'indice sta chiuso nell'apertura: 23 pillole, una per voce, e il primo schermo resta la risposta.
    const index = must(
      /<details class="page-detail"><summary>[^<]+<\/summary><nav class="vocabulary-index"[\s\S]*?<\/nav><\/details>/.exec(html),
      `${lang}: indice`
    )[0];
    assert.deepEqual(
      [...index.matchAll(/href="#([\w-]+)"/g)].map(match => match[1]),
      [...GLOSSARY_IDS]
    );
  }
});

// «Sul sito:» dice dove si incontra la parola: ogni pagina pubblicata che porta a una voce con un link
// deve essere fra le pagine della voce (la home è /#conti; /analisi non è pubblicata).
void test("ogni pagina che porta a una parola compare fra le pagine «Sul sito» di quella parola", async () => {
  const entries = new Map<string, readonly string[]>(glossaryEntries(it, "it-IT").map(entry => [entry.id, entry.pages]));
  let checked = 0;
  for (const page of await htmlPages()) {
    if (page.startsWith("en/") || page === "analisi.html" || page === "vocabolario.html") continue;
    const path = page === "index.html" ? "/#conti" : `/${page.replace(/\.html$/, "")}`;
    for (const match of (await readText(`public/${page}`)).matchAll(/href="\/vocabolario#([\w-]+)"/g)) {
      const id = must(match[1], "ancora");
      const pages = must(entries.get(id), `voce ${id}`);
      assert.ok(pages.includes(path), `public/${page} porta a #${id}, ma la voce non elenca ${path} fra le pagine «Sul sito»`);
      checked += 1;
    }
  }
  assert.ok(checked >= 15, `solo ${checked} collegamenti controllati`);
});

void test("l'esempio sull'inflazione fa lo stesso calcolo di «Rivalutato a oggi» sull'indice ISTAT", async () => {
  const data: InflationSnapshot = await snapshot("inflation.json", isInflationSnapshot);
  const view = must(inflationExample(it, "it-IT", data), "esempio sull'inflazione");
  assert.equal(view.range.max, data.latestYear - 1);
  const year = view.range.value;
  const latest = must(data.index[String(data.latestYear)], "indice dell'ultimo anno");
  const at = must(data.index[String(year)], "indice dell'anno di partenza");
  const expected = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    (100 * latest) / at
  );
  assert.ok(view.output(year).html.includes(expected), `per il ${year} l'esempio deve scrivere ${expected}`);
  assert.match(view.note, /Calcolo del portale/);
  assert.ok(
    view.note.includes(`con base ${data.latestYear}`),
    "la nota dice su quale anno rivaluta, così resta vera se il rendiconto e l'indice non finiscono lo stesso anno"
  );
});

void test("l'esempio sull'IRPEF usa gli scaglioni di irpef.ts e distingue aliquota marginale e media", () => {
  const view = irpefExample(it, "it-IT");
  assert.ok(view.range.max < 200_000, "sopra i 200.000 € gli scaglioni da soli non bastano più");
  const html = view.output(30_000).html;
  // La cifra come la scrive il sito (numberFormat: il punto delle migliaia anche a quattro cifre).
  const tax = numberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(estimateIrpef(30_000));
  assert.ok(html.includes(tax), `su 30.000 € l'esempio deve scrivere ${tax}, la stima a scaglioni di irpef.ts`);
  assert.ok(html.includes("Aliquota marginale 33%"), "a 30.000 € l'ultimo euro cade nello scaglione del 33%");
  assert.ok(html.includes("Aliquota media 23,7%"), "7.100 € su 30.000 € fanno il 23,7%");
  assert.match(view.note, /Stima del portale/);
});

void test("l'esempio su media e mediana scrive i numeri della Banca d'Italia e un intervallo, non un'interpolazione", async () => {
  const data: WealthSnapshot = await snapshot("wealth.json", isWealthSnapshot);
  const view = must(medianExample(it, "it-IT", data), "esempio su media e mediana");
  const row = must(
    data.series.find(item => item.year === view.range.value),
    "anno dell'esempio"
  );
  const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const html = view.output(row.year).html;
  assert.ok(html.includes(euro.format(must(row.medianWealth, "mediana"))), "manca la mediana pubblicata");
  // L'ultimo anno si ferma a un trimestre: lo stesso periodo che /ricchezza scrive nella risposta.
  if (data.coverage.latestQuarter !== null && data.coverage.latestQuarter < 4 && row.year === data.coverage.latestYear) {
    assert.ok(html.includes(`è la mediana del ${data.coverage.latestQuarter}° trimestre ${row.year}`), html);
  }
  assert.ok(html.includes(euro.format(must(row.meanWealth, "media"))), "manca la media pubblicata");
  const thresholds = must(
    data.thresholds.find(item => item.year === row.year),
    "soglie dell'anno"
  );
  const mean = must(row.meanWealth, "media");
  const interval = /Fra (?:il |l’)(\d+)% e (?:il |l’)(\d+)% delle famiglie/.exec(html);
  assert.ok(interval, "la quota di famiglie sotto la media va detta come intervallo fra due soglie");
  const low = Number(interval[1]);
  const high = Number(interval[2]);
  const byPercentile: Readonly<Record<number, number>> = {
    20: thresholds.p20,
    40: thresholds.p40,
    50: thresholds.p50,
    60: thresholds.p60,
    70: thresholds.p70,
    80: thresholds.p80,
    90: thresholds.p90
  };
  const threshold = (percentile: number): number => must(byPercentile[percentile], `soglia p${percentile}`);
  assert.ok(threshold(low) <= mean && mean < threshold(high), `la media ${mean} deve stare fra p${low} e p${high}`);
});

void test("l'esempio su accertato, riscosso e versato usa le stesse somme di /previsto-e-speso", async () => {
  // Lo stesso snapshot della pagina (execution.json, 150 KB), non più analyses.json (7 MB).
  const data: ExecutionSnapshot = await snapshot("execution.json", isExecutionSnapshot);
  const view = must(collectionExample(it, "it-IT", data), "esempio su accertato, riscosso e versato");
  const row = must(
    data.revenueCollection.find(item => item.year === view.range.value),
    "anno dell'esempio"
  );
  assert.equal(view.range.value, data.budgetExecution.at(-1)?.year, "il cursore parte dall'anno che /previsto-e-speso mostra");
  const totals = revenueCollectionTotals(row);
  const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const html = view.output(row.year).html;
  assert.ok(html.includes(euro.format((totals.collected / totals.assessed) * 100)), "la quota riscossa ogni 100 € accertati non torna");
  assert.ok(html.includes(euro.format((totals.paidToTreasury / totals.assessed) * 100)), "la quota versata ogni 100 € accertati non torna");
  assert.match(view.note, /calcolo del portale/);
});

void test("gli scaglioni IRPEF sono scritti una volta sola, in irpef.ts: le frasi li leggono da lì", () => {
  for (const file of ["vocabolario.ts"]) {
    assert.doesNotMatch(
      readSiteModule(file),
      /\b(?:28|50)[._]000\b/,
      `src/site/${file}: una soglia IRPEF scritta a mano resterebbe indietro alla prossima legge di bilancio`
    );
  }
  assert.ok(readSiteModule("vocabolario.ts").includes("irpefBracketList("), "la voce «Scaglione» deve scrivere gli scaglioni da irpef.ts");
});

void test("sotto il titolo compare il nome delle fonti quando è diverso, in italiano come in inglese", () => {
  const differing = glossaryEntries(it, "it-IT")
    .filter(entry => entry.official.toLocaleLowerCase("it") !== entry.term.toLocaleLowerCase("it"))
    .map(entry => entry.id);
  assert.deepEqual(differing, ["previsione-definitiva", "pagato", "accertato", "riscosso", "versato", "pil", "rivalutato-a-oggi"]);
  assert.ok(readSiteModule("vocabolario.ts").includes("t`Nelle fonti:`"), "il nome delle fonti ha la sua etichetta");
});

// Le voci stanno nell'HTML perché la pagina arrivi completa e non salti quando parte il
// JavaScript; il testo però resta scritto una volta sola, in vocabolario.ts e en.ts. Se una delle
// due copie non è più quella che il registro scrive: node scripts/build-vocabulary.ts.
void test("le voci scritte nelle due pagine statiche sono quelle del registro, in italiano e in inglese", async () => {
  const { staticVocabulary, vocabularyPagePath, withVocabulary } = await import("../scripts/build-vocabulary.ts");
  for (const lang of ["it", "en"] as const) {
    const html = await readFile(vocabularyPagePath(lang), "utf8");
    assert.equal(
      html,
      withVocabulary(html, await staticVocabulary(lang)),
      `${lang}: voci statiche non allineate al registro, esegui node scripts/build-vocabulary.ts`
    );
    assert.equal((html.match(/class="vocabulary-entry"/g) ?? []).length, GLOSSARY_IDS.length, `${lang}: ogni parola ha la sua voce nell'HTML`);
    // Consegna, «Riferimenti»: fonte e pagina per ogni voce, scritte sotto la definizione.
    assert.equal((html.match(/class="vocabulary-where"/g) ?? []).length, GLOSSARY_IDS.length, `${lang}: ogni voce dice dove la incontri`);
    assert.equal(
      (html.match(/class="vocabulary-source"><span>[^<]+<\/span> <a href="https:/g) ?? []).length,
      GLOSSARY_IDS.length,
      `${lang}: ogni voce ha la sua fonte`
    );
    assert.match(
      html,
      /<section class="related-questions"[^>]*>[\s\S]*?<div class="next-grid"><a href=/,
      `${lang}: in fondo la griglia delle altre domande, scritta dal registro`
    );
    assert.doesNotMatch(html, /aria-busy|vocabulary-loading/, `${lang}: niente segnaposto di caricamento`);
  }
});
