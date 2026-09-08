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
import { isTerritorialAccountsSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";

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
