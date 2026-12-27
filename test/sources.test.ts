import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DATASET_PAGES } from "../scripts/build-datasets.ts";
import { sourceSnapshots, sourcesPagePath, staticSources, withSources } from "../scripts/build-sources.ts";
import { canonicalHref, navPages } from "../scripts/build-vocabulary.ts";
import { translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { MAIN_PAGES, startPath } from "../src/site/page-start.ts";
import { SOURCE_FAMILIES, SOURCE_PAGES, sourceEntries, sourceFamily, sourceRows, sourcesCounts, sourcesMarkup } from "../src/site/sources-model.ts";
import { escapeHtml } from "../src/site/text.ts";
import type { Translate } from "../src/site/types.ts";

const data = sourceSnapshots();
const t = translator({});

void test("la mappa copre ogni pagina di dati e gli snapshot che carica", () => {
  assert.deepEqual(
    new Set(SOURCE_PAGES.map(page => page.href)),
    new Set(
      navPages("it")
        .filter(page => page.href !== "/in-un-grafico")
        .map(page => page.href)
    )
  );
  for (const page of SOURCE_PAGES) {
    const entry = MAIN_PAGES.find(([id]) => id === page.page)?.[1];
    assert.ok(entry, page.page);
    assert.ok(page.uses.length > 0, page.href);
    const browserFiles = page.uses.filter(use => !use.buildOnly).map(use => `/data/${use.file}`);
    assert.deepEqual(new Set(browserFiles), new Set([...entry.data, ...entry.later].map(path => startPath(path, "it"))), page.href);
  }
  assert.deepEqual(sourcesCounts(t, sourceRows(t, data)), { pages: SOURCE_PAGES.length, sources: 8 });
});

void test("ogni pagina di dati fuori dalla home dichiara nel Dataset tutti e soli i file del catalogo", () => {
  const topics = SOURCE_PAGES.filter(page => page.page !== "home");
  assert.deepEqual(new Set(Object.keys(DATASET_PAGES)), new Set(topics.map(page => page.href.slice(1))));
  for (const page of topics) {
    const dataset = DATASET_PAGES[page.href.slice(1)];
    assert.ok(dataset, page.href);
    assert.deepEqual(new Set(dataset.files), new Set(page.uses.map(use => use.file)), page.href);
  }
});

void test("lavoro: il catalogo include il conteggio annuale, senza scaricarlo nel browser", () => {
  const page = SOURCE_PAGES.find(item => item.page === "labour");
  assert.ok(page);
  const annual = page.uses.find(use => use.file === "pensions.json");
  assert.ok(annual?.buildOnly);
  assert.deepEqual(annual.keys, ["employed"]);
});

void test("la ricchezza viene da Banca d’Italia e il debito da Eurostat, con perimetri distinti", () => {
  const rows = sourceRows(t, data);
  assert.deepEqual(new Set(rows.filter(row => row.href === "/ricchezza").map(row => row.family)), new Set(["bancaditalia", "istat"]));
  // Dal 25 dicembre 2026 l'ultimo mese del debito è della Banca d'Italia; tutto il resto è Eurostat.
  const debtRows = rows.filter(row => row.href === "/debito-pubblico" && row.file === "debt.json");
  assert.equal(debtRows.filter(row => row.family === "bancaditalia").length, 1);
  assert.ok(debtRows.every(row => row.family === "eurostat" || (row.family === "bancaditalia" && row.about.includes("fine mese"))));
  const interest = rows.find(row => row.codes.includes("gov_10a_main"));
  assert.ok(interest);
  assert.match(interest.about, /maturati/);
  assert.doesNotMatch(interest.about, /pagati/);
  assert.match(rows.find(row => row.href === "/pensioni" && row.codes.includes("spr_rec_sumt"))?.about ?? "", /non delle sole pensioni/);
  const education = SOURCE_PAGES.find(page => page.page === "debt")?.uses.find(use => use.file === "state-account.json" && use.keys.includes("spending-deep"));
  assert.ok(education, "le missioni del confronto interessi/istruzione hanno la propria fonte BDAP");
  assert.match(education.about(t), /bilancio dello Stato/);
  assert.match(education.about(t), /022.*023.*stesso anno/);
});

void test("i collegamenti portano ai file ufficiali specifici, non a un catalogo generico", () => {
  const income = sourceEntries(t, "income.json", data);
  assert.equal(income.find(entry => entry.key === "distribution")?.url, data["income.json"].sources.distribution);
  assert.equal(income.find(entry => entry.key === "ageTotals")?.url, data["income.json"].sources.ageTotals);
  assert.equal(sourceEntries(t, "wealth.json", data)[0]?.url, data["wealth.json"].source.fileUrl);
  assert.equal(
    sourceEntries(t, "euro-journey.json", data).find(entry => entry.key === "oilBulletin")?.url,
    data["euro-journey.json"].source.oilBulletin.fileUrl
  );
  const markup = staticSources("it", data).map;
  for (const rate of ["vatStandard", "vatReduced", "vatSuperReduced"] as const) {
    const law = data["euro-journey.json"].rates[rate].at(-1);
    assert.ok(law);
    assert.ok(markup.includes(`href="${escapeHtml(law.url)}" target="_blank" rel="noreferrer">${escapeHtml(law.reference)}`), law.reference);
  }
});

void test("ogni riga dice l'anno più recente dei suoi dati, letto dallo snapshot", () => {
  const rows = sourceRows(t, data);
  for (const row of rows) {
    const undated = row.family === "governments" || row.family === "laws" || row.file === "world-shapes.json" || /^(?:Confini|Il punto)/.test(row.about);
    assert.equal(row.latest.length === 0, undated, `${row.href}: ${row.about}`);
  }
  const latest = (href: string, file: string): readonly number[] => [
    ...new Set(rows.filter(row => row.href === href && row.file === file).flatMap(row => row.latest))
  ];
  assert.deepEqual(latest("/redditi", "income.json"), [data["income.json"].taxYear]);
  assert.deepEqual(latest("/regioni", "territorial-accounts.json"), [data["territorial-accounts.json"].years.at(-1)]);
  // I beneficiari di pensione si fermano prima degli occupati: l'anno in coda senza valore non conta.
  const italians = data["pensions.json"].countries.filter(row => row.geo === "IT" && row.beneficiaries !== null).map(row => row.year);
  const beneficiaries = rows.find(row => row.codes.includes("spr_pns_ben"));
  assert.ok(beneficiaries);
  assert.ok(beneficiaries.latest.includes(Math.max(...italians)));
});

void test("nessun dataset sparisce in silenzio dalla mappa", () => {
  const debt = data["debt.json"];
  const changed = {
    ...data,
    "debt.json": { ...debt, source: { ...debt.source, datasets: debt.source.datasets.filter(dataset => dataset.id !== "interestPaid") } }
  };
  assert.throws(() => sourceRows(t, changed), /interestPaid/);
});

void test("l’inglese mantiene i nomi ufficiali delle fonti", () => {
  for (const family of ["bdap", "bancaditalia", "finanze", "cpt", "oilBulletin", "istat", "eurostat"] as const)
    assert.equal(sourceFamily(translator(EN), family).name, sourceFamily(t, family).name, family);
});

void test("ogni testo dinamico del catalogo ha la sua traduzione inglese", () => {
  const checked: Translate = (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    assert.ok(Object.hasOwn(EN, key), key);
    return translator(EN)(strings, ...values);
  };
  sourcesMarkup({ t: checked, locale: "en-GB", pages: navPages("en"), localHref: canonicalHref("en"), data });
  for (const family of SOURCE_FAMILIES) sourceFamily(checked, family);
});

for (const lang of ["it", "en"] as const) {
  void test(`${lang}: HTML aggiornato, link locali tradotti e tutti i file scaricabili`, () => {
    const html = readFileSync(sourcesPagePath(lang), "utf8");
    assert.equal(withSources(html, staticSources(lang, data)), html, "rigenerare con build-sources.ts");
    const markup = staticSources(lang, data);
    for (const spec of SOURCE_PAGES) assert.ok(markup.map.includes(`href="${canonicalHref(lang)(spec.href)}"`), spec.href);
    for (const file of new Set(sourceRows(t, data).map(row => row.file))) assert.ok(markup.files.includes(`href="/data/${file}"`), file);
    assert.doesNotMatch(markup.map, /href="(?:undefined|null|javascript:)/);
  });
}

void test("i segnaposto mancanti o duplicati fermano la generazione", () => {
  const html = readFileSync(sourcesPagePath("it"), "utf8");
  assert.throws(() => withSources(html.replace("<!-- fonti:lead:fine -->", ""), staticSources("it", data)), /segnaposto/);
});
