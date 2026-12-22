import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  officialCptUrl,
  fetchOfficialText,
  parseCptCsv,
  parseCptCategoryCsv,
  populationUrl,
  buildSnapshot,
  validateSnapshot,
  SOURCE_FILES,
  REGION_CODES,
  LEVEL_IDS,
  FIRST_YEAR,
  INTEREST_FILE,
  POPULATION_FIRST_YEAR,
  type CptCategoryRow,
  type CptRow,
  type TerritorialAccountsDraft
} from "../scripts/sync-territorial-accounts.ts";
import { isTerritorialAccountsSnapshot, type TerritorialAccountsSnapshot } from "../src/site/types.ts";
import { must } from "../src/site/errors.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import {
  DEFAULT_TERRITORY,
  TERRITORY_COUNT,
  componentLimit,
  euroFigure,
  historySeries,
  latestYear,
  rankPerHead,
  rankingEnds,
  regionsClasses,
  regionsTables,
  regionsTexts,
  regionsWidths,
  residual,
  shortName,
  spendingWithoutInterest,
  territoryCode,
  territoryCsv,
  territoryCsvName,
  territoryHistory
} from "../src/site/regioni-model.ts";
import { translator } from "../src/site/leads.ts";
import { rankBarClass, rankBars } from "../src/site/rank-bars.ts";
import { isRecord, isUnknownArray } from "../scripts/guards.ts";
import { escapeRegExp } from "./regexp-helpers.ts";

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
  interest: CptCategoryRow[];
  population: Map<string, Map<number, number>>;
}

function fixtureRows(years = 24): FixtureRows {
  const rows: FixtureRows = { revenue: [], spending: [], interest: [], population: new Map() };
  REGION_CODES.forEach((code, regionIndex) => {
    const macro = Number(code) >= 13 && Number(code) <= 20 ? "Mezzogiorno" : "Centro-Nord";
    for (let offset = 0; offset < years; offset += 1) {
      for (const [levelIndex, level] of LEVEL_IDS.entries()) {
        rows.revenue.push({ macro, code, name: `Regione ${code}`, level, year: FIRST_YEAR + offset, value: 100 + regionIndex + levelIndex + offset / 10 });
        rows.spending.push({ macro, code, name: `Regione ${code}`, level, year: FIRST_YEAR + offset, value: 90 + regionIndex + levelIndex });
      }
      // La tavola per categoria: gli interessi e il totale, che torna con la somma dei tre livelli.
      const year = FIRST_YEAR + offset;
      rows.interest.push({ code, category: INTEREST_FILE.category, year, value: 5 });
      rows.interest.push({ code, category: INTEREST_FILE.totalCategory, year, value: 3 * (90 + regionIndex) + 3 });
      // Gli abitanti mancano solo nel primo anno, come Emilia-Romagna e Marche nel 2000.
      if (year >= POPULATION_FIRST_YEAR || code !== "08") {
        const people = rows.population.get(code) ?? new Map<number, number>();
        people.set(year, 1_000_000 + regionIndex);
        rows.population.set(code, people);
      }
    }
  });
  return rows;
}

// Le tre cose che i fixture aggiungono ai due totali: la tavola degli interessi, gli abitanti e l’indirizzo Eurostat.
function extra(rows: FixtureRows): { interestRows: CptCategoryRow[]; population: Map<string, Map<number, number>>; populationUrl: string } {
  return { interestRows: rows.interest, population: rows.population, populationUrl: populationUrl(FIRST_YEAR + 23).href };
}

void test("buildSnapshot somma i tre livelli di amministrazione e conserva anni, territori e fonte", () => {
  const rows = fixtureRows();
  const snapshot = buildSnapshot({ ...extra(rows), revenueRows: rows.revenue, spendingRows: rows.spending, retrievedAt: "2026-09-07T10:00:00.000Z" });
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
  const good = buildSnapshot({ ...extra(rows), revenueRows: rows.revenue, spendingRows: rows.spending });
  assert.doesNotThrow(() => {
    validateSnapshot(good);
  });
  assert.throws(() => buildSnapshot({ ...extra(rows), revenueRows: rows.revenue.slice(1), spendingRows: rows.spending }), /Manca un livello/);
  assert.throws(
    () => buildSnapshot({ ...extra(rows), revenueRows: [...rows.revenue, must(rows.revenue[0], "prima riga di rows.revenue")], spendingRows: rows.spending }),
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

async function localSnapshot(): Promise<TerritorialAccountsSnapshot> {
  const path = fileURLToPath(new URL("../public/data/territorial-accounts.json", import.meta.url));
  const snapshot: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isTerritorialAccountsSnapshot(snapshot)) throw new SnapshotShapeError(path, "Snapshot territorial-accounts.json non nella forma attesa");
  return snapshot;
}

const it = translator({});
const en = translator(EN);

// Il titolo della pagina è la domanda del menu, parola per parola, in italiano e in inglese; sotto, la
// risposta con le cifre è già nell'HTML (scripts/build-leads.ts). Il menu del territorio ha i 21 territori
// dello snapshot, Trento e Bolzano separati, con i codici CPT e il Piemonte di partenza.
void test("/regioni apre con la domanda del menu e la risposta, e il menu ha i 21 territori dello snapshot", async () => {
  const accounts = await localSnapshot();
  const question = "In quali territori le entrate pubbliche superano le spese?";
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  assert.ok(nav.includes(`question: t\`${question}\``), "la domanda è quella di NAV_LINKS");
  for (const [page, title] of [
    ["../public/regioni.html", question],
    ["../public/en/regioni.html", EN[question]]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1]?.replace(/\s+/g, " ").trim();
    assert.equal(heading, title, `${page}: il titolo`);
    assert.match(html, /<b id="regions-answer" data-lead="regions-lead">[^<]*\d[^<]*<\/b>/, `${page}: la risposta con le cifre è già nell'HTML`);
    const select = must(/<select id="regions-territory" disabled>([\s\S]*?)<\/select>/.exec(html)?.[1], `${page}: il menu del territorio`);
    const options = [...select.matchAll(/<option value="(\d{2})"( selected)?>([^<]+)<\/option>/g)];
    assert.deepEqual(
      options.map(option => [option[1], option[3]?.replaceAll("&#39;", "'")]),
      accounts.regions.map(region => [region.code, region.name]),
      `${page}: i territori del menu sono quelli dello snapshot, nell'ordine dei CPT`
    );
    assert.deepEqual(
      options.filter(option => option[2] !== undefined).map(option => option[1]),
      [DEFAULT_TERRITORY],
      `${page}: il Piemonte è il territorio di partenza`
    );
    // Le guide CPT sul dominio ufficiale, alle pagine dei paragrafi citati.
    for (const file of [
      "guida-ai-conti-pubblici-territoriali-cpt.pdf#page=91",
      "sistan_aggiornamenti-metodologici-rispetto-alla-guida-cpt_anno-2022.pdf#page=3"
    ]) {
      const link = must(new RegExp(`href="([^"]+/${escapeRegExp(file)})"`).exec(html)?.[1], `${page}: ${file}`);
      assert.match(new URL(link).hostname, /(^|\.)politichecoesione\.governo\.it$/, `${page}: ${file} sul dominio ufficiale`);
    }
  }
  assert.equal(TERRITORY_COUNT, accounts.regions.length);
});

// La formula della consegna (data-plan, «Regioni e ricchezza»), rifatta sul file di prova della consegna:
// per ogni territorio e ogni anno, entrate, spese senza interessi e residuo per abitante arrotondati all'euro
// dopo la divisione, con gli abitanti Eurostat dello stesso anno.
void test("il residuo per abitante riproduce le cifre di prova della consegna, territorio per territorio e anno per anno", async () => {
  const accounts = await localSnapshot();
  const evidence: unknown = JSON.parse(await readFile(new URL("./fixtures/regioni-eur-pro-capite.json", import.meta.url), "utf8"));
  if (!isRecord(evidence) || !isUnknownArray(evidence["territories"])) throw new SnapshotShapeError("regioni-eur-pro-capite.json", "file di prova fuori forma");
  let checked = 0;
  for (const item of evidence["territories"]) {
    if (!isRecord(item) || typeof item["code"] !== "string" || !isUnknownArray(item["series"]))
      throw new SnapshotShapeError("regioni-eur-pro-capite.json", "territorio fuori forma");
    const code = item["code"];
    const history = new Map(territoryHistory(accounts, code).map(row => [row.year, row]));
    for (const point of item["series"]) {
      if (!isRecord(point) || typeof point["year"] !== "number") throw new SnapshotShapeError("regioni-eur-pro-capite.json", "anno fuori forma");
      const year = point["year"];
      const row = must(history.get(year), `${code} ${String(year)}`);
      assert.equal(row.population, point["population"], `${code} ${String(year)}: abitanti`);
      assert.equal(row.revenue, point["revenueEURPerResident"], `${code} ${String(year)}: entrate`);
      assert.equal(row.spending, point["spendingExInterestEURPerResident"], `${code} ${String(year)}: spese senza interessi`);
      assert.equal(row.residual, point["residualEURPerResident"], `${code} ${String(year)}: residuo`);
      // Arrotondate a parte, le due componenti possono scostarsi di 1 euro dal residuo arrotondato, mai di più.
      assert.ok(Math.abs(row.revenue - row.spending - row.residual) <= 1, `${code} ${String(year)}: scarto di arrotondamento`);
      checked += 1;
    }
  }
  assert.ok(checked >= 21 * 23, `${String(checked)} punti confrontati`);
  const year = must(latestYear(accounts), "ultimo anno con gli abitanti");
  const rows = rankPerHead(accounts, year);
  assert.equal(rows.length, 21);
  assert.deepEqual(
    rows.map(row => row.residual),
    rows.map(row => row.residual).sort((a, b) => b - a),
    "la classifica va dal residuo più alto al più basso"
  );
});

// Ogni territorio, in italiano e in inglese: risposta, barre, storia, tabelle e file dicono
// tutti lo stesso territorio e le stesse cifre, e la scala delle due barre non cambia con il territorio.
void test("ogni territorio aggiorna insieme frasi, barre, storia, tabelle e file, sulla stessa misura", async () => {
  const accounts = await localSnapshot();
  const year = must(latestYear(accounts), "ultimo anno con gli abitanti");
  const limit = componentLimit(accounts, year);
  const ranking = rankPerHead(accounts, year);
  for (const region of accounts.regions) {
    const row = must(
      ranking.find(item => item.code === region.code),
      region.code
    );
    const digits = (value: string | undefined): string => (value ?? "").replace(/[^\d]/g, "");
    for (const [t, locale] of [
      [it, "it-IT"],
      [en, "en-GB"]
    ] as const) {
      const base = must(regionsTexts(t, locale, accounts), `frasi di partenza ${locale}`);
      const texts = must(regionsTexts(t, locale, accounts, region.code), `${region.code} ${locale}`);
      assert.deepEqual(Object.keys(texts).sort(), Object.keys(base).sort(), `${region.code} ${locale}: le stesse voci`);
      for (const key of ["regions-territory-label", "regions-history-label"])
        assert.ok(must(texts[key], key).includes(region.name), `${region.code} ${locale}: ${key} nomina il territorio`);
      // La classifica non dipende dal territorio scelto.
      // La classifica non dipende dal territorio scelto: cambia solo la riga che lo nomina.
      for (const key of Object.keys(texts).filter(name => (name.startsWith("regions-rank") && name !== "regions-rank-pick") || name === "regions-lead"))
        assert.equal(texts[key], base[key], `${region.code} ${locale}: ${key}`);
      assert.ok(
        must(texts["regions-rank-pick"], "riga del territorio").includes(region.name),
        `${region.code} ${locale}: la classifica nomina il territorio scelto`
      );
      // La risposta della seconda domanda dice da che parte sta la differenza, senza segno.
      assert.doesNotMatch(must(texts["regions-territory-value"], "risposta"), /[+\u2212-]/, `${region.code} ${locale}: la risposta non ha segno`);
      // Le due barre della seconda domanda stanno su una scala comune, uguale per tutti i territori.
      for (const key of ["regions-territory-axis", "regions-territory-scale-high"])
        assert.equal(texts[key], base[key], `${region.code} ${locale}: ${key} è la stessa per tutti`);
      assert.ok(digits(texts["regions-territory-scale-high"]).startsWith(String(limit)), `${region.code} ${locale}: la scala arriva alla misura comune`);
      // La differenza scritta sotto la barra è il residuo, senza segno, con la parola che dice da che parte sta.
      assert.equal(
        digits(texts["regions-territory-gap-value"]),
        digits(texts["regions-territory-value"]),
        `${region.code} ${locale}: la differenza è il residuo`
      );
      // La storia: la riga «Sotto lo zero» c'è solo se la linea ci scende, e allora la risposta porta i segni
      // come il disegno, a meno che i due capi stiano sopra lo zero.
      const history = territoryHistory(accounts, region.code);
      const first = must(history[0], "primo anno");
      const last = must(history.at(-1), "ultimo anno");
      const key = must(texts["regions-history-key"], "riga sopra la storia");
      assert.equal(
        key.startsWith(t`Sotto lo zero: spese più alte delle entrate.`),
        history.some(item => item.residual < 0),
        `${region.code} ${locale}: la riga sotto lo zero`
      );
      // L'ultimo salto: di quanto si sono mosse spese ed entrate, con il segno, nell'ultimo anno.
      const before = must(history.at(-2), "penultimo anno");
      const figure = (value: number): string => euroFigure(t, locale, value);
      assert.ok(
        key.endsWith(
          t`Dal ${before.year} al ${last.year}: spese ${figure(last.spending - before.spending)}, entrate ${figure(last.revenue - before.revenue)}.`
        ),
        `${region.code} ${locale}: l'ultimo anno a parole`
      );
      // La risposta conta gli anni dalla stessa parte dell'ultimo, sul totale degli anni disegnati.
      const same = history.filter(item => (last.residual < 0 ? item.residual < 0 : item.residual > 0)).length;
      assert.equal(texts["regions-history-value"], t`${same} su ${history.length}`, `${region.code} ${locale}: gli anni dalla stessa parte`);
      assert.ok(must(texts["regions-history-label"], "storia").includes(String(first.year)), `${region.code} ${locale}: il primo anno`);
      const tables = must(regionsTables(t, locale, accounts, region.code), `${region.code} tabelle`);
      assert.equal(tables.ranking.rows.length, 21);
      assert.equal(tables.history.rows.length, territoryHistory(accounts, region.code).length);
      assert.ok(tables.territory.caption.includes(region.name));
      assert.equal(
        digits(texts["regions-territory-value"]),
        digits(must(tables.territory.rows[4], "riga del residuo")[2]),
        `${region.code} ${locale}: residuo`
      );
      const csv = must(territoryCsv(t, accounts, region.code), `${region.code} CSV`)
        .trim()
        .split("\n");
      assert.equal(csv.length, territoryHistory(accounts, region.code).length + 1, `${region.code}: una riga per anno più l'intestazione`);
      assert.ok(must(csv.at(-1), "ultima riga").startsWith(`${region.code},`), `${region.code}: il file è del territorio scelto`);
      assert.ok(must(csv.at(-1), "ultima riga").endsWith(`,${String(row.residual)}`), `${region.code}: il residuo nel file`);
    }
    const widths = must(regionsWidths(accounts, region.code), region.code);
    // Due barre sulla scala comune: la più corta fino al valore minore, la differenza come ultimo pezzo
    // della barra delle entrate (piena se le entrate sono più alte, tratteggiata se sono più basse).
    const at = (name: string): number => Number.parseFloat(must(widths[name], `${region.code}: ${name}`));
    const position = (value: number): number => (value / limit) * 100;
    const near = (actual: number, expected: number, label: string): void => {
      assert.ok(Math.abs(actual - expected) <= 0.15, `${region.code}: ${label}`);
    };
    near(at("regions-territory-gap-start"), position(Math.min(row.revenue, row.spending)), "la parte comune");
    near(at("regions-territory-gap-start") + at("regions-territory-gap"), position(Math.max(row.revenue, row.spending)), "fino al valore maggiore");
    near(at("regions-territory-reference"), position(row.spending), "spese sulla scala comune");
    assert.deepEqual(
      historySeries(accounts, region.code).flatMap(point => (point.value === null ? [] : [point.value])),
      territoryHistory(accounts, region.code).map(item => item.residual),
      `${region.code}: il grafico e la tabella hanno gli stessi valori`
    );
  }
  assert.equal(territoryCsvName(accounts, "22"), "regioni-22.csv");
  // La seconda domanda: i due capi della classifica, le loro entrate e le loro spese sulla scala comune. La
  // risposta è la distanza più grande, e solo quella è in primario; non cambia con il territorio scelto.
  const ends = rankingEnds(ranking);
  assert.equal(ends.first.code, must(ranking[0], "primo").code);
  assert.equal(ends.last.code, must(ranking.at(-1), "ultimo").code);
  const endsText = must(regionsTexts(it, "it-IT", accounts), "frasi dei due capi");
  const endsWidth = must(regionsWidths(accounts), "larghezze dei due capi");
  const endsClass = must(regionsClasses(accounts), "classi dei due capi");
  const figures = (value: string | undefined): number => Number((value ?? "").replace(/[^\d]/g, ""));
  assert.equal(figures(endsText["regions-ends-value"]), Math.max(Math.abs(ends.revenueGap), Math.abs(ends.spendingGap)));
  for (const [kind, first, last, answers] of [
    ["revenue", ends.first.revenue, ends.last.revenue, ends.byRevenue],
    ["spending", ends.first.spending, ends.last.spending, !ends.byRevenue]
  ] as const) {
    const name = `regions-ends-${kind}`;
    assert.equal(figures(endsText[`${name}-first`]), first, `${kind}: il primo`);
    assert.equal(figures(endsText[`${name}-last`]), last, `${kind}: l'ultimo`);
    assert.equal(figures(endsText[`${name}-gap-value`]), Math.abs(first - last), `${kind}: la distanza`);
    const reference = Number.parseFloat(must(endsWidth[`${name}-reference`], name));
    assert.ok(Math.abs(reference - (last / limit) * 100) <= 0.1, `${kind}: la barra sulla scala comune`);
    const names = must(endsClass[`${name}-pair`], name).split(" ");
    assert.equal(names.includes("is-gap-answer"), answers, `${kind}: in primario solo la distanza che risponde`);
    assert.equal(names.includes("is-below"), first < last, `${kind}: tratteggiata quando il primo sta sotto`);
  }
  assert.deepEqual(
    Object.entries(must(regionsTexts(it, "it-IT", accounts, "20"), "frasi")).filter(([name]) => name.startsWith("regions-ends")),
    Object.entries(endsText).filter(([name]) => name.startsWith("regions-ends")),
    "i due capi non seguono il territorio scelto"
  );
  // La classifica della prima domanda: una riga con il nome per territorio, dal residuo più alto, la barra
  // a destra dello zero dove le entrate superano le spese e a sinistra dove sono più basse; in primario
  // solo il territorio scelto, mai un colore per «chi vince».
  const above = ranking.filter(item => item.residual > 0).length;
  const texts = must(regionsTexts(it, "it-IT", accounts), "frasi");
  assert.ok(must(texts["regions-lead"], "apertura").includes(`${String(above)} territori su ${String(ranking.length)}`));
  for (const code of [DEFAULT_TERRITORY, "20"]) {
    const classes = must(regionsClasses(accounts, code), `classi ${code}`);
    ranking.forEach((item, index) => {
      const n = String(index + 1);
      assert.equal(classes[`regions-rank-row-${n}`], rankBarClass(item.residual, item.code === code), `${code}: riga ${n}`);
      assert.equal(texts[`regions-rank-name-${n}`], shortName(it, item.name), `nome ${n}`);
    });
  }
  const bars = must(rankBars(ranking.map(item => item.residual)), "barre");
  const widths = must(regionsWidths(accounts), "larghezze");
  assert.equal(widths["regions-rank-zero"], `${String(bars.zero)}%`, "lo zero dentro il binario");
  ranking.forEach((_, index) => {
    const bar = must(bars.rows[index], "barra");
    assert.equal(widths[`regions-rank-bar-${String(index + 1)}`], `${String(bar.width)}%`);
    assert.equal(widths[`regions-rank-offset-${String(index + 1)}`], `${String(bar.offset)}%`);
  });
});

// Un codice che lo snapshot non ha (il Trentino-Alto Adige, 04, che i CPT dividono in due; un codice scritto
// a mano) riporta al territorio di partenza invece di rompere la pagina.
void test("un codice di territorio ignoto riporta al Piemonte", async () => {
  const accounts = await localSnapshot();
  for (const asked of ["04", "99", "", "Lombardia", null, undefined]) assert.equal(territoryCode(accounts, asked), DEFAULT_TERRITORY, String(asked));
  assert.equal(territoryCode(accounts, "22"), "22");
  assert.deepEqual(regionsTexts(it, "it-IT", accounts, "04"), regionsTexts(it, "it-IT", accounts));
});

// Gli abitanti non si stimano: un anno senza abitanti resta un vuoto nella storia (null nel grafico, fuori
// dalla tabella e dal file), e la classifica si fa solo negli anni con gli abitanti di tutti i territori.
void test("un anno senza abitanti resta vuoto: niente interpolazione e niente zero", async () => {
  const accounts = await localSnapshot();
  const gap = 2010;
  const index = accounts.years.indexOf(gap);
  const last = accounts.years.length - 1;
  const previous = must(accounts.years[last - 1], "penultimo anno");
  const holed: TerritorialAccountsSnapshot = {
    ...accounts,
    regions: accounts.regions.map(region =>
      region.code === "03" ? { ...region, population: region.population.map((value, i) => (i === index || i === last ? null : value)) } : region
    )
  };
  assert.equal(
    territoryHistory(holed, "03").some(row => row.year === gap),
    false
  );
  assert.equal(historySeries(holed, "03").find(point => point.year === gap)?.value, null);
  assert.deepEqual(rankPerHead(holed, gap), []);
  // L'ultimo anno senza gli abitanti della Lombardia: la classifica scende all'anno prima, per tutti.
  assert.equal(latestYear(holed), previous);
  assert.ok(must(regionsTexts(it, "it-IT", holed)?.["regions-rank-axis"], "asse della classifica").includes(String(previous)));
  assert.equal(must(regionsTables(it, "it-IT", holed, "03"), "tabelle").history.rows.length, territoryHistory(accounts, "03").length - 2);
});

// I totali CPT non comprendono prestiti né la loro restituzione, ma la spesa comprende gli interessi sul
// debito, che i CPT attribuiscono alla regione di chi detiene i titoli. Il residuo della pagina li toglie
// (la correzione della guida CPT, 5.3), e la tavola degli interessi deve contare la stessa spesa dei totali.
void test("gli interessi sono una parte della spesa e il residuo li toglie", async () => {
  const accounts = await localSnapshot();
  assert.ok(accounts.source.datasets.some(dataset => dataset.code === INTEREST_FILE.code && dataset.category === INTEREST_FILE.category));
  const latest = accounts.years.length - 1;
  let interest = 0;
  for (const region of accounts.regions) {
    const value = must(region.interest[latest], `interessi di ${region.name}`);
    interest += value;
    assert.ok(value >= 0 && value < must(region.spending.total[latest], region.name), `${region.name}: interessi dentro la spesa`);
    assert.equal(
      residual(region, latest),
      must(region.revenue.total[latest], region.name) - spendingWithoutInterest(region, latest),
      `${region.name}: residuo senza interessi`
    );
  }
  // Gli interessi della PA superano i 40 miliardi l'anno: meno vuol dire che è cambiata la riga letta.
  assert.ok(interest > 40_000, `interessi ${interest} milioni: riga o unità cambiate?`);
  const lombardia = must(
    accounts.regions.find(region => region.name === "Lombardia"),
    "Lombardia"
  );
  assert.ok(must(lombardia.interest[latest], "Lombardia") > interest / 10, "la Lombardia porta più di un decimo degli interessi");
});

// Gli abitanti vengono da Eurostat, ci sono per tutti i 21 territori dal 2001 e la classifica per abitante
// si fa solo in quegli anni.
void test("gli abitanti Eurostat coprono ogni territorio dal 2001 e la classifica per abitante parte da lì", async () => {
  const accounts = await localSnapshot();
  assert.equal(accounts.source.population.code, "demo_r_d2jan");
  assert.equal(new URL(accounts.source.population.url).hostname, "ec.europa.eu");
  for (const region of accounts.regions)
    region.population.forEach((people, index) => {
      const year = must(accounts.years[index], `anno ${index}`);
      if (year >= POPULATION_FIRST_YEAR) assert.ok(typeof people === "number" && people > 100_000, `${region.name} ${year}: ${String(people)} abitanti`);
    });
  assert.deepEqual(rankPerHead(accounts, FIRST_YEAR), [], "nel 2000 mancano Emilia-Romagna e Marche: niente classifica");
  const latest = must(accounts.years.at(-1), "ultimo anno");
  const rows = rankPerHead(accounts, latest);
  assert.equal(rows.length, 21);
  // Gli abitanti dei 21 territori sommati fanno l'Italia: fra 55 e 62 milioni.
  const people = rows.reduce((sum, row) => sum + row.population, 0);
  assert.ok(people > 55_000_000 && people < 62_000_000, `${people} abitanti in Italia`);
});

void test("parseCptCategoryCsv tiene solo gli interessi e il totale, e rifiuta le righe che non riconosce", () => {
  const header = "Territorio;Regione per Dettaglio;Categoria Spese;Anno;S - Consolidato PA";
  const text = [
    header,
    `92 - Mezzogiorno;19 - Sicilia;S - 301 - Spese di personale;2023;10239,96`,
    `92 - Mezzogiorno;19 - Sicilia;${INTEREST_FILE.category};2023;1779,44`,
    `92 - Mezzogiorno;19 - Sicilia;${INTEREST_FILE.totalCategory};2023;74537,78`,
    ""
  ].join("\r\n");
  assert.deepEqual(parseCptCategoryCsv(text, INTEREST_FILE), [
    { code: "19", category: INTEREST_FILE.category, year: 2023, value: 1779.44 },
    { code: "19", category: INTEREST_FILE.totalCategory, year: 2023, value: 74537.78 }
  ]);
  assert.throws(() => parseCptCategoryCsv(text.replace("Anno", "Year"), INTEREST_FILE), /Intestazione/);
  assert.throws(() => parseCptCategoryCsv(text.replace("1779,44", "1.779,44"), INTEREST_FILE), /non riconosciuti/);
  assert.throws(
    () => parseCptCategoryCsv([header, `92 - Mezzogiorno;19 - Sicilia;S - 301 - Spese di personale;2023;1`].join("\n"), INTEREST_FILE),
    /nessuna riga/
  );
});

void test("buildSnapshot rifiuta una tavola degli interessi che non torna con i totali e abitanti mancanti dopo il 2000", () => {
  const rows = fixtureRows();
  const shifted = rows.interest.map(row =>
    row.category === INTEREST_FILE.totalCategory && row.code === "03" && row.year === 2010 ? { ...row, value: row.value + 50 } : row
  );
  assert.throws(() => buildSnapshot({ ...extra(rows), interestRows: shifted, revenueRows: rows.revenue, spendingRows: rows.spending }), /non tornano/);
  const missing = new Map(rows.population);
  const lombardia = new Map(must(missing.get("03"), "abitanti 03"));
  lombardia.delete(2015);
  missing.set("03", lombardia);
  assert.throws(() => buildSnapshot({ ...extra(rows), population: missing, revenueRows: rows.revenue, spendingRows: rows.spending }), /Abitanti incompleti/);
  assert.equal(populationUrl(2023).searchParams.getAll("geo").length, 21, "la richiesta a Eurostat chiede i 21 territori");
});
