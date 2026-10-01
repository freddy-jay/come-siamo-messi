import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  officialCptUrl,
  fetchOfficialText,
  parseCptCsv,
  buildSnapshot,
  validateSnapshot,
  SOURCE_FILES,
  REGION_CODES,
  LEVEL_IDS,
  FIRST_YEAR,
  type CptRow,
  type TerritorialAccountsDraft
} from "../scripts/sync-territorial-accounts.ts";
import { isTerritorialAccountsSnapshot, type TerritorialAccountsSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { readSiteModule } from "../scripts/site-modules.ts";
import { EN } from "../src/site/i18n/en.ts";
import { residualChartLabels, residualTableRows } from "../src/site/regioni-model.ts";

const REVENUE = SOURCE_FILES[0];

void test("accetta solo HTTPS sul dominio della Presidenza del Consiglio, senza credenziali, porte o domini simili", () => {
  assert.equal(officialCptUrl(REVENUE.url).href, REVENUE.url);
  for (const url of [
    REVENUE.url.replace("https:", "http:"),
    REVENUE.url.replace("politichecoesione.governo.it", "politichecoesione.governo.it.evil.test"),
    REVENUE.url.replace("politichecoesione.governo.it", "evilpolitichecoesione.governo.it"),
    REVENUE.url.replace("https://", "https://user:pw@"),
    REVENUE.url.replace("governo.it/", "governo.it:8443/"),
    "https://politichecoesione.gov.it/media/x.csv"
  ])
    assert.throws(() => officialCptUrl(url), url);
});

void test("rifiuta i redirect verso altri domini e gli errori HTTP prima di leggere il file", async () => {
  await assert.rejects(
    fetchOfficialText(REVENUE.url, () => Promise.resolve(new Response(null, { status: 302, headers: { location: "https://evil.test/file.csv" } }))),
    /non ufficiale/
  );
  await assert.rejects(
    fetchOfficialText(REVENUE.url, () => Promise.resolve(new Response("no", { status: 404 }))),
    /404/
  );
  await assert.rejects(
    fetchOfficialText(REVENUE.url, () => Promise.resolve(new Response(null, { status: 302, headers: { location: REVENUE.url } }))),
    /redirect/i
  );
  assert.equal(await fetchOfficialText(REVENUE.url, () => Promise.resolve(new Response("a;b"))), "a;b");
});

const HEADER = "Territorio;Regione per Dettaglio;Tipologia di Soggetti;Categoria Entrate;Anno;E - Consolidato PA";
const row = (region: string, level: string, year: number, value: string, macro = "91 - Centro-Nord"): string =>
  `${macro};${region};${level};E - 163 - TOTALE ENTRATE;${year};${value}`;

void test("parseCptCsv legge separatore, decimali con la virgola e ignora la riga vuota del file ufficiale", () => {
  const text = [
    HEADER,
    row("03 - Lombardia", "Amministrazioni Centrali", 2023, "123456,789"),
    ";;;;;",
    row("19 - Sicilia", "Amministrazioni Locali", 2000, "10", "92 - Mezzogiorno"),
    ""
  ].join("\r\n");
  assert.deepEqual(parseCptCsv(text, REVENUE), [
    { macro: "Centro-Nord", code: "03", name: "Lombardia", level: "central", year: 2023, value: 123456.789 },
    { macro: "Mezzogiorno", code: "19", name: "Sicilia", level: "local", year: 2000, value: 10 }
  ]);
});

void test("parseCptCsv rifiuta intestazioni, categorie, livelli e numeri che non riconosce", () => {
  assert.throws(
    () => parseCptCsv([HEADER.replace("Anno", "Year"), row("03 - Lombardia", "Amministrazioni Centrali", 2023, "1")].join("\n"), REVENUE),
    /Intestazione/
  );
  assert.throws(
    () =>
      parseCptCsv([HEADER, row("03 - Lombardia", "Amministrazioni Centrali", 2023, "1").replace("163 - TOTALE ENTRATE", "100 - TRIBUTI")].join("\n"), REVENUE),
    /categoria/
  );
  assert.throws(() => parseCptCsv([HEADER, row("03 - Lombardia", "Imprese Pubbliche", 2023, "1")].join("\n"), REVENUE), /non riconosciuti/);
  assert.throws(() => parseCptCsv([HEADER, row("03 - Lombardia", "Amministrazioni Centrali", 2023, "1.234,5")].join("\n"), REVENUE), /non riconosciuti/);
  assert.throws(() => parseCptCsv([HEADER, row("Lombardia", "Amministrazioni Centrali", 2023, "1")].join("\n"), REVENUE), /non riconosciuti/);
  assert.throws(() => parseCptCsv(HEADER, REVENUE), /nessuna riga/);
});

interface FixtureRows {
  revenue: CptRow[];
  spending: CptRow[];
}

function fixtureRows(years = 24): FixtureRows {
  const rows: FixtureRows = { revenue: [], spending: [] };
  REGION_CODES.forEach((code, regionIndex) => {
    const macro = Number(code) >= 13 && Number(code) <= 20 ? "Mezzogiorno" : "Centro-Nord";
    for (let offset = 0; offset < years; offset += 1) {
      for (const [levelIndex, level] of LEVEL_IDS.entries()) {
        rows.revenue.push({ macro, code, name: `Regione ${code}`, level, year: FIRST_YEAR + offset, value: 100 + regionIndex + levelIndex + offset / 10 });
        rows.spending.push({ macro, code, name: `Regione ${code}`, level, year: FIRST_YEAR + offset, value: 90 + regionIndex + levelIndex });
      }
    }
  });
  return rows;
}

void test("buildSnapshot somma i tre livelli di amministrazione e conserva anni, territori e fonte", () => {
  const rows = fixtureRows();
  const snapshot = buildSnapshot({ revenueRows: rows.revenue, spendingRows: rows.spending, retrievedAt: "2026-09-07T10:00:00.000Z" });
  assert.equal(snapshot.years.length, 24);
  assert.deepEqual(
    snapshot.regions.map(region => region.code),
    REGION_CODES
  );
  const lombardia = must(
    snapshot.regions.find(region => region.code === "03"),
    "regione Lombardia nello snapshot di prova"
  );
  assert.equal(
    must(lombardia.revenue.total[0], "lombardia.revenue.total[0]"),
    must(lombardia.revenue.central[0], "lombardia.revenue.central[0]") +
      must(lombardia.revenue.regional[0], "lombardia.revenue.regional[0]") +
      must(lombardia.revenue.local[0], "lombardia.revenue.local[0]")
  );
  assert.equal(lombardia.spending.total.length, 24);
  assert.equal(must(snapshot.source.datasets[0], "snapshot.source.datasets[0]").rows, rows.revenue.length);
  assert.match(snapshot.source.note.toLowerCase(), /non proviene da bdap/);
});

void test("validateSnapshot rifiuta livelli mancanti, identità violate, territori inattesi e tavole non ufficiali", () => {
  const rows = fixtureRows();
  const good = buildSnapshot({ revenueRows: rows.revenue, spendingRows: rows.spending });
  assert.doesNotThrow(() => {
    validateSnapshot(good);
  });
  assert.throws(() => buildSnapshot({ revenueRows: rows.revenue.slice(1), spendingRows: rows.spending }), /Manca un livello/);
  assert.throws(
    () => buildSnapshot({ revenueRows: [...rows.revenue, must(rows.revenue[0], "prima riga di rows.revenue")], spendingRows: rows.spending }),
    /duplicato/
  );
  // Le varianti sotto ricostruiscono lo snapshot buono con un solo valore alterato: i
  // campi dei tipi condivisi sono readonly, quindi si costruiscono array e oggetti nuovi
  // invece di mutare la copia, con lo stesso identico effetto sul valore passato a
  // validateSnapshot().
  const identity: TerritorialAccountsDraft = {
    ...good,
    regions: good.regions.map((region, index) =>
      index === 0
        ? { ...region, spending: { ...region.spending, total: region.spending.total.map((value, position) => (position === 3 ? value + 1 : value)) } }
        : region
    )
  };
  assert.throws(() => {
    validateSnapshot(identity);
  }, /Identità/);
  const territories: TerritorialAccountsDraft = {
    ...good,
    regions: good.regions.map((region, index) => (index === 0 ? { ...region, code: "04" } : region))
  };
  assert.throws(() => {
    validateSnapshot(territories);
  }, /Territori/);
  const foreign: TerritorialAccountsDraft = {
    ...good,
    source: {
      ...good.source,
      datasets: good.source.datasets.map((dataset, index) => (index === 1 ? { ...dataset, url: "https://evil.test/sp.csv" } : dataset))
    }
  };
  assert.throws(() => {
    validateSnapshot(foreign);
  }, /non ufficiale/);
  const gap: TerritorialAccountsDraft = { ...good, years: good.years.map((year, index) => (index === 5 ? 2099 : year)) };
  assert.throws(() => {
    validateSnapshot(gap);
  }, /Anni/);
});

void test("lo snapshot locale è coerente, dichiarato come fonte esterna a BDAP e copre ogni regione dal 2000", async () => {
  const path = fileURLToPath(new URL("../public/data/territorial-accounts.json", import.meta.url));
  const snapshot: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isTerritorialAccountsSnapshot(snapshot)) throw new SnapshotShapeError(path, "Snapshot territorial-accounts.json non nella forma attesa");
  validateSnapshot(snapshot);
  assert.match(new URL(snapshot.source.catalogUrl).hostname, /(^|\.)politichecoesione\.governo\.it$/);
  assert.equal(snapshot.source.universe, "PA");
  assert.equal(snapshot.source.unit, "MIO_EUR");
  assert.equal(snapshot.source.license.name, "CC BY 3.0 IT");
  assert.ok(must(snapshot.years.at(-1), "ultimo anno dello snapshot") >= 2023);
  const latest = snapshot.years.length - 1;
  const totals = snapshot.regions.reduce(
    (acc, region) => ({
      revenue: acc.revenue + must(region.revenue.total[latest], `revenue.total[${latest}] per ${region.name}`),
      spending: acc.spending + must(region.spending.total[latest], `spending.total[${latest}] per ${region.name}`)
    }),
    { revenue: 0, spending: 0 }
  );
  // Entrate e spese pubbliche italiane superano i mille miliardi: un totale più
  // basso vuol dire che il file è cambiato di unità o di universo.
  assert.ok(totals.revenue > 800_000 && totals.spending > 800_000, `totali ${JSON.stringify(totals)} in milioni: unità o universo cambiati?`);
  assert.ok(snapshot.regions.some(region => region.name === "Lombardia") && snapshot.regions.some(region => region.name.includes("Trento")));
});

// Il titolo della pagina è la domanda del menu, parola per parola, in italiano e in inglese, come su
// /pensioni: chi arriva dal menu ritrova la domanda che ha scelto. Sotto, la risposta la scrive il
// codice dentro la frase d'apertura, e nessun mazzo di schede si mette fra la risposta e il grafico.
// Sopra la domanda c'è l'occhiello di ogni pagina (D9): il trattino, poi fonte e ambito.
void test("/regioni apre con la domanda del menu e la risposta, senza mazzo di schede", async () => {
  const question = "Quali regioni versano più di quanto ricevono?";
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  assert.match(nav, new RegExp(`href: "/regioni",[\\s\\S]{0,120}question: t\`${question.replace(/[?]/g, "\\?")}\``), "la domanda è quella di NAV_LINKS");
  for (const [page, title] of [
    ["../public/regioni.html", question],
    ["../public/en/regioni.html", EN[question]]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    // Un <br> è un a capo deciso dalla copia, non una parola.
    const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/
      .exec(html)?.[1]
      ?.replace(/<br\s*\/?>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    assert.equal(heading, title, `${page}: il titolo`);
    assert.match(
      html,
      /<p><b data-regions-lead data-lead="regions">[^<]*\d[^<]*<\/b> <span data-lead="regions-ends">[^<]*\d/,
      `${page}: la risposta con le cifre è già nell'HTML`
    );
    assert.match(
      html,
      /<p class="eyebrow"><span><\/span> Conti Pubblici Territoriali · Presidenza del Consiglio<\/p>\s*<h1/,
      `${page}: l'occhiello sopra la domanda`
    );
  }
  const source = readSiteModule("regioni.ts");
  assert.doesNotMatch(source, /question-deck|role="tablist"/, "niente mazzo di schede fra la risposta e il grafico");
});

// La nota sul Lazio dice la regola della guida dei Conti Pubblici Territoriali con la sua data (2007)
// e porta al paragrafo che la scrive, poi all'aggiornamento del 2022 che ha cambiato la base della
// spesa dei ministeri: tutti e due sul sito della Presidenza del Consiglio. La regola, non una
// spiegazione inventata.
void test("la nota sul Lazio cita la guida CPT del 2007 e l'aggiornamento del 2022, sul dominio ufficiale", () => {
  const source = readSiteModule("regioni.ts");
  for (const name of ["CPT_GUIDE_URL", "CPT_UPDATE_2022_URL"]) {
    const url = new RegExp(`const ${name} = "([^"]+)"`).exec(source)?.[1];
    assert.ok(url, `${name}: l'indirizzo sta in una costante con nome`);
    assert.match(new URL(url).hostname, /(^|\.)politichecoesione\.governo\.it$/, `${name} sul dominio ufficiale`);
  }
  assert.match(
    source,
    /Un’avvertenza sul Lazio: secondo la guida CPT del 2007,[^`]*`\)\} <a href="\$\{escapeHtml\(`\$\{CPT_GUIDE_URL\}#page=91`\)\}"/,
    "la nota data la regola e porta alla pagina del paragrafo 5.1"
  );
  assert.match(source, /t`Guida CPT del 2007, paragrafo 5\.1`/);
  assert.match(
    source,
    /t`Dal 2022, per la spesa dei ministeri,[^`]*`\)\} <a href="\$\{escapeHtml\(`\$\{CPT_UPDATE_2022_URL\}#page=3`\)\}"/,
    "e cita l'aggiornamento del 2022"
  );
});

// Il residuo si arrotonda una volta sola: la colonna dei valori del grafico e la tabella lo scrivono
// uguale, per ogni anno e ogni territorio. Prima il grafico riceveva miliardi già arrotondati a due
// decimali e li riarrotondava a uno: Veneto 2023 era +13,3 nel grafico e +13,2 nella tabella.
void test("il grafico e la tabella del residuo scrivono la stessa cifra, ogni anno e ogni territorio", async () => {
  const path = fileURLToPath(new URL("../public/data/territorial-accounts.json", import.meta.url));
  const snapshot: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isTerritorialAccountsSnapshot(snapshot)) throw new SnapshotShapeError(path, "Snapshot territorial-accounts.json non nella forma attesa");
  const accounts: TerritorialAccountsSnapshot = snapshot;
  for (const locale of ["it-IT", "en-GB"]) {
    for (const year of accounts.years) {
      const chart = new Map<string, string>(residualChartLabels(accounts, year, locale).map(row => [row.name, row.label]));
      const table = residualTableRows(accounts, year, locale);
      assert.equal(chart.size, table.length, `${year}: stesse righe`);
      for (const [name, , , cell] of table) assert.equal(chart.get(name), cell, `${locale} ${year} ${name}`);
    }
  }
  const cells = new Map(residualTableRows(accounts, 2023, "it-IT").map(([name, , , cell]) => [name, cell]));
  assert.equal(cells.get("Veneto"), "+13,2");
  assert.equal(cells.get("Emilia Romagna"), "+13,3");
  // La pagina usa queste due funzioni, e nessun arrotondamento a parte prima di ECharts.
  const source = readSiteModule("regioni.ts");
  assert.match(source, /residualChartLabels\(accounts, year, locale\)/);
  assert.match(source, /residualTableRows\(accounts, year, locale\)/);
  assert.doesNotMatch(source, /toFixed\(/, "nessun valore arrotondato prima del grafico");
});
