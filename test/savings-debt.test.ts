import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { householdBondColumns, householdBudgetColumns, italyEuLines } from "../src/site/italy-model.ts";
import { DEBT_HOLDER_KEYS, translator, type DebtHolderKey } from "../src/site/leads.ts";
import {
  assetShare,
  budgetAnswer,
  ASSET_KEYS,
  countryPoints,
  foreignSide,
  foreignYears,
  groupMeans,
  lentAbroad,
  realBudget,
  savingsDebtClasses,
  savingsDebtTables,
  savingsDebtTexts,
  savingsDebtWidths
} from "../src/site/savings-debt-model.ts";
import { isDebtSnapshot, isSavingsDebtSnapshot, type DebtSnapshot, type SavingsDebtSnapshot } from "../src/site/types.ts";

// /risparmio-e-debito: lo snapshot dei conti per settore (Eurostat) e il modello che ne scrive la pagina.
async function data(): Promise<{ sectors: SavingsDebtSnapshot; debt: DebtSnapshot }> {
  const sectors: unknown = JSON.parse(await readFile(new URL("../public/data/savings-debt.json", import.meta.url), "utf8"));
  const debt: unknown = JSON.parse(await readFile(new URL("../public/data/debt.json", import.meta.url), "utf8"));
  if (!isSavingsDebtSnapshot(sectors) || !isDebtSnapshot(debt)) throw new Error("snapshot non nella forma attesa");
  return { sectors, debt };
}

void test("i saldi dei quattro settori si annullano ogni anno, in Italia e nell'area dell'euro", async () => {
  const { sectors } = await data();
  for (const rows of [sectors.balances.italy, sectors.balances.euroArea]) {
    assert.ok(rows.length >= 10);
    for (const row of rows) {
      const sum = row.households + row.corporations + row.government + row.restOfWorld;
      assert.ok(Math.abs(sum) <= row.gdp * 0.001, `${row.year}: i saldi sommano a ${sum}`);
    }
  }
});

void test("solo fonti Eurostat, e i paesi hanno debito e risparmio in un intervallo credibile", async () => {
  const { sectors } = await data();
  for (const dataset of sectors.source.datasets) assert.match(dataset.apiUrl, /^https:\/\/ec\.europa\.eu\/eurostat\//);
  const points = countryPoints(sectors);
  assert.ok(points.length >= 25);
  assert.ok(points.some(point => point.geo === "IT"));
  for (const point of points) {
    assert.ok(point.debt > 0 && point.debt < 300, point.geo);
    assert.ok(point.saving > -20 && point.saving < 60, point.geo);
  }
});

void test("il lato di un anno si legge dal segno del valore pieno, mai da una cifra arrotondata", () => {
  assert.equal(foreignSide(0.4), "borrowed");
  assert.equal(foreignSide(178), "borrowed");
  assert.equal(foreignSide(-0.4), "lent");
  assert.equal(foreignSide(0), "balanced");
  assert.equal(foreignSide(null), "missing");
  assert.equal(foreignSide(Number.NaN), "missing");
  const years = foreignYears([
    { year: 2000, restOfWorld: 0.4 },
    { year: 2001, restOfWorld: -0.4 },
    { year: 2002, restOfWorld: 0 },
    { year: 2003, restOfWorld: null }
  ]);
  assert.deepEqual(years, { borrowed: [2000], lent: [2001], balanced: [2002], missing: [2003] });
});

void test("dal 1995 l'Italia ha prestato all'estero in 18 anni su 31 e preso in prestito in 13, il 2000 compreso", async () => {
  const { sectors } = await data();
  const rows = sectors.balances.italy;
  const row2000 = must(
    rows.find(row => row.year === 2000),
    "2000"
  );
  // +178 milioni: 0,014 euro ogni 100 di PIL, zero a un decimale, ma l'estero ha prestato all'Italia.
  assert.ok(row2000.restOfWorld > 0 && Math.round((row2000.restOfWorld / row2000.gdp) * 1000) === 0);
  const years = foreignYears(rows);
  assert.deepEqual(years.borrowed, [2000, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2022]);
  assert.equal(years.lent.length, 18);
  assert.deepEqual(years.balanced, []);
  assert.deepEqual(years.missing, []);
  const snapshots = await data();
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  const en = must(savingsDebtTexts(translator(EN), "en-GB", snapshots), "texts");
  assert.equal(
    it["sd-history-years"],
    "Dal 1995 al 2025 l’Italia ha prestato all’estero in 18 anni su 31: dal 1995 al 1999, nel 2001, dal 2013 al 2021 e dal 2023 al 2025."
  );
  assert.equal(
    en["sd-history-years"],
    "From 1995 to 2025, Italy lent abroad in 18 years out of 31: from 1995 to 1999, in 2001, from 2013 to 2021 and from 2023 to 2025."
  );
  assert.equal(
    it["sd-area-amounts"],
    "Con l’estero, ogni 100\u00a0€ di PIL, nel 2025 l’Italia ha prestato 0,83\u00a0€; l’area dell’euro, nel 2025, ha prestato 1,90\u00a0€."
  );
});

void test("debito e risparmio dei paesi: Francia, Irlanda, le medie dei gruppi", async () => {
  const snapshots = await data();
  const points = countryPoints(snapshots.sectors);
  assert.equal(points.length, 26);
  const round = (value: number): number => Math.round(value * 10) / 10;
  const france = must(
    points.find(point => point.geo === "FR"),
    "FR"
  );
  assert.deepEqual([round(france.debt), round(france.saving)], [115.7, 21.9]);
  const ireland = must(
    points.find(point => point.geo === "IE"),
    "IE"
  );
  assert.deepEqual([round(ireland.debt), round(ireland.saving)], [34.8, 27.7]);
  const third = must(groupMeans(points, 8), "terzi");
  assert.ok(Math.abs(third.high - 20.9842) < 0.001 && Math.abs(third.low - 23.0485) < 0.001, JSON.stringify(third));
  const half = must(groupMeans(points, 13), "metà");
  assert.ok(half.high > half.low, "con le metà l'ordine si inverte");
  // Le tre barre della prima domanda: le due metà e l'Italia, sulla scala di tutti i paesi.
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  const en = must(savingsDebtTexts(translator(EN), "en-GB", snapshots), "texts");
  assert.deepEqual(
    ["high", "low", "italy"].map(key => [it[`sd-group-${key}-name`], it[`sd-group-${key}-value`]]),
    [
      ["13 paesi con più debito", "21,2\u00a0€"],
      ["13 paesi con meno debito", "20,7\u00a0€"],
      ["Italia, il secondo debito più alto", "21,2\u00a0€"]
    ]
  );
  assert.equal(en["sd-group-high-value"], "€21.2");
  assert.equal(it["sd-group-limit"], "30\u00a0€");
  const widths = must(savingsDebtWidths(snapshots), "larghezze");
  assert.equal(widths["sd-group-high"], `${String(round((half.high / 30) * 100))}%`);
});

void test("con un numero dispari di paesi quello nel mezzo è nominato, e non sparisce", async () => {
  const snapshots = await data();
  const { countries } = snapshots.sectors;
  const first = must(countries.rows[0], "un paese");
  const rows = [...countries.rows, { ...first, geo: "BG", debt: 59.2 }];
  const odd = { ...snapshots, sectors: { ...snapshots.sectors, countries: { ...countries, rows, missing: [] } } };
  const it = must(savingsDebtTexts(translator({}), "it-IT", odd), "scritte");
  assert.equal(
    it["sd-phone-context"],
    "Il portale ha diviso in due gruppi, per debito, i 27 paesi UE con i dati del 2025. Quello nel mezzo, Bulgaria, resta fuori dai gruppi."
  );
  assert.equal(it["sd-group-high-name"], "13 paesi con più debito");
});

void test("l'area dell'euro e l'Italia prestano al resto del mondo 1,90 e 0,83 euro ogni 100 di PIL", async () => {
  const { sectors } = await data();
  const area = must(sectors.balances.euroArea.at(-1), "area");
  const italy = must(sectors.balances.italy.at(-1), "Italia");
  assert.equal(Math.round(lentAbroad(area) * 100) / 100, 1.9);
  assert.equal(Math.round(lentAbroad(italy) * 100) / 100, 0.83);
});

void test("le voci delle attività delle famiglie non superano il totale", async () => {
  const { sectors } = await data();
  for (const assets of [sectors.households.italy, sectors.households.euroArea]) {
    const sum = ASSET_KEYS.reduce((total, key) => total + assetShare(assets, key), 0);
    assert.ok(sum <= 100.05, `le voci fanno ${sum}`);
  }
});

void test("la pagina si scrive in italiano e in inglese, con ogni cifra e larghezza", async () => {
  const snapshots = await data();
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  const en = must(savingsDebtTexts(translator(EN), "en-GB", snapshots), "texts");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(it).sort());
  assert.equal(
    it["sd-lead"],
    "Nel 2025 non emerge un legame chiaro nei 26 paesi UE con dati disponibili. Ogni 100\u00a0€ di PIL, famiglie e imprese hanno risparmiato in media 21,2\u00a0€ nei 13 paesi con più debito e 20,7\u00a0€ nei 13 con meno."
  );
  assert.equal(
    en["sd-lead"],
    "In 2025, the 26 EU countries with available data showed no clear pattern. Per €100 of GDP, households and firms saved on average €21.2 in the 13 countries with the most debt and €20.7 in the 13 with the least."
  );
  // Domanda 2: il saldo B9 detto come prestito; il segno dell'estero è spiegato nella sua riga.
  assert.equal(it["sd-italy-value"], "88,6\u00a0mld\u00a0€");
  assert.equal(it["sd-italy-restOfWorld-name"], "Estero: ha preso in prestito dall’Italia");
  assert.equal(it["sd-italy-saved"], "Famiglie e imprese insieme hanno risparmiato, al lordo, 480,2\u00a0miliardi di euro.");
  // Chi possiede il debito: ogni cifra arrotondata da sola, la più grande per prima.
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(n => it[`sd-pile-${String(n)}-value`]),
    ["34,3\u00a0€", "32,6\u00a0€", "18,5\u00a0€", "11,8\u00a0€", "2,7\u00a0€"]
  );
  assert.match(must(it["sd-holders-rounding"], "arrotondamento"), /52,9/);
  // Le cinque voci delle attività, Altro compreso.
  assert.equal(it["sd-asset-5-name"], "Altro (prestiti, crediti commerciali, altre voci)");
  for (const [key, value] of Object.entries(it)) assert.doesNotMatch(value, /NaN|undefined|Infinity/, key);
  for (const [key, value] of Object.entries(en)) assert.doesNotMatch(value, /NaN|undefined|Infinity/, key);
  const widths = must(savingsDebtWidths(snapshots), "larghezze");
  for (const [key, value] of Object.entries(widths)) assert.match(value, /^\d+(\.\d+)?%$/, key);
});

void test("i titoli di Stato delle famiglie: un anno per colonna dal 2012, giù fino al 2021 e poi su", async () => {
  const snapshots = await data();
  const bonds = snapshots.sectors.householdBonds;
  assert.equal(bonds[0]?.year, 2012);
  assert.ok(bonds.every((row, index) => row.year === 2012 + index));
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  assert.equal(it["sd-held-value"], "343,2\u00a0mld\u00a0€");
  assert.equal(it["sd-held-note"], "Erano 217,4\u00a0mld\u00a0€ a fine 2012, scesi a 127,1\u00a0mld\u00a0€ a fine 2021.");
  const columns = householdBondColumns("it-IT", snapshots.sectors);
  assert.equal(columns.match(/<li>/g)?.length, bonds.length);
  // La cifra e l'anno solo sulle tre colonne che la frase nomina.
  assert.deepEqual(
    [...columns.matchAll(/<b[^>]*>([^<]+)<\/b>/g)].map(match => match[1]),
    ["217,4", "127,1", "343,2"]
  );
  assert.deepEqual(
    [...columns.matchAll(/<small>(\d+)<\/small>/g)].map(match => match[1]),
    ["2012", "2021", "2025"]
  );
  assert.match(columns, /is-answer" style="height:100%"/);
});

void test("gli interessi accanto all'UE: 3,8 euro ogni 100 di PIL contro 1,9, tutti gli anni dal 1995", async () => {
  const snapshots = await data();
  const { years, italyBreaks } = snapshots.sectors.interest;
  assert.deepEqual(years[0], { year: 1995, italy: 11.1, eu: 5.3 });
  assert.ok(years.every((row, index) => row.year === 1995 + index));
  assert.deepEqual(italyBreaks, [2010]);
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  assert.equal(it["sd-interest-value"], "3,8\u00a0€");
  assert.equal(it["sd-interest-note"], "ogni 100\u00a0€ di PIL. Nell’Unione europea 1,9\u00a0€.");
  // Il cambio di calcolo si vede: la linea italiana riparte, quella dell'UE no, e la chiave dice da quando.
  for (const series of [snapshots.sectors.householdRate, snapshots.sectors.interest]) {
    const drawn = italyEuLines(translator({}), "it-IT", series);
    assert.equal(/class="is-answer" d="([^"]+)"/.exec(drawn)?.[1]?.match(/M/g)?.length, 2);
    assert.equal(/class="is-eu" d="([^"]+)"/.exec(drawn)?.[1]?.match(/M/g)?.length, 1);
  }
  assert.match(must(it["sd-interest-key"], "chiave"), /dal 2010 cambia il calcolo/);
  assert.match(must(it["sd-rate-key"], "chiave"), /dal 2010 cambia il calcolo/);
  assert.match(must(it["sd-rate-missing"], "paesi senza dati"), /Bulgaria/);
});

void test("reddito e spese delle famiglie: tolta l'inflazione, dal 2010 il reddito è fermo e le spese salgono", async () => {
  const snapshots = await data();
  const budget = realBudget(snapshots.sectors);
  assert.equal(budget[0]?.year, 2010);
  const last = must(snapshots.sectors.householdBudget.years.at(-1), "ultimo anno");
  // Nell'ultimo anno i prezzi sono i suoi: le cifre sono quelle pubblicate, e la differenza è il risparmio.
  assert.deepEqual(budget.at(-1), { year: last.year, income: last.income, spending: last.spending });
  assert.equal(last.income - last.spending, 157_983);
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  assert.equal(it["sd-budget-value"], "Spendono di più");
  assert.equal(it["sd-budget-note"], "Dal 2010 al 2025, tolta l’inflazione, in tutto: spese +1,9%, reddito +0,1%.");
  const columns = householdBudgetColumns("it-IT", snapshots.sectors);
  assert.equal(columns.match(/<li/g)?.length, budget.length);
  assert.deepEqual(
    [...columns.matchAll(/<b[^>]*>([^<]+)<\/b>/g)].map(match => match[1]),
    ["181", "243", "158"]
  );
});

void test("perché resta meno: quattro casi, e nessuno quando il risparmio non è sceso", () => {
  const first = { year: 2010, income: 100, spending: 90 };
  const answer = (income: number, spending: number): string => budgetAnswer(first, { year: 2020, income, spending });
  assert.equal(answer(101, 95), "spendMore");
  assert.equal(answer(95, 88), "earnLess");
  assert.equal(answer(98, 92), "both");
  assert.equal(answer(110, 95), "neither");
});

// /debito-pubblico colora le sue sei pile in ordine: primario, parte 1, 2, 3, 4, grigio. Qui ogni gruppo ha
// il colore che ha là; banche e altri intermediari, sommati, tengono quello delle banche.
void test("chi possiede il debito: ogni gruppo ha il colore che ha in /debito-pubblico", async () => {
  const snapshots = await data();
  const row = must(snapshots.debt.holders.at(-1), "detentori");
  const order = [...DEBT_HOLDER_KEYS].sort((a, b) => row[b] - row[a]);
  const tones = ["is-answer", "tone-1", "tone-2", "tone-3", "tone-4", "tone-rest"];
  const there = (key: DebtHolderKey): string => `coin-stack ${must(tones[order.indexOf(key)], key)}`;
  const classes = must(savingsDebtClasses(snapshots), "classi");
  assert.deepEqual(
    [1, 2, 3, 4, 5].map(n => classes[`sd-pile-${String(n)}`]),
    [there("restOfWorld"), there("otherBanks"), there("centralBank"), there("householdsOther"), there("nonFinancialCorp")]
  );
});

void test("il risparmio delle famiglie: 10,8 euro ogni 100 di reddito in Italia, 14,3 nell'UE, anni senza salti dal 1999", async () => {
  const snapshots = await data();
  const { years, countries, missing, italyBreaks } = snapshots.sectors.householdRate;
  assert.equal(must(years[0], "primo anno").year, 1999);
  years.forEach((row, index) => {
    assert.equal(row.year, 1999 + index);
  });
  assert.deepEqual(years.at(-1), { year: 2025, italy: 10.78, eu: 14.31 });
  assert.deepEqual(italyBreaks, [2010]);
  assert.equal(countries.length + missing.length, 27);
  assert.equal(
    must(
      countries.find(row => row.geo === "IT"),
      "IT"
    ).rate,
    10.78
  );
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  assert.equal(it["sd-rate-value"], "10,8\u00a0€");
  assert.equal(it["sd-rate-note"], "risparmiati ogni 100\u00a0€ di reddito dopo le tasse. Nell’Unione europea 14,3\u00a0€.");
  assert.match(must(it["sd-rate-breaks"], "interruzione"), /2010/);
  // Un tasso negativo resta negativo nella tabella, con il segno meno vero.
  const table = savingsDebtTables(translator({}), "it-IT", snapshots).rateCountries;
  assert.equal(must(table.rows.at(-1), "ultimo paese")[1], "−3,9\u00a0€");
});
