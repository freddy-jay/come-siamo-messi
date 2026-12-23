import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { DEBT_HOLDER_KEYS, translator, type DebtHolderKey } from "../src/site/leads.ts";
import {
  assetShare,
  ASSET_KEYS,
  countryPoints,
  defaultPeer,
  foreignSide,
  foreignYears,
  groupMeans,
  householdsHolding,
  lentAbroad,
  meanSaving,
  pairTexts,
  savingsDebtClasses,
  savingsDebtHeights,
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

void test("debito e risparmio dei paesi: Francia, Irlanda, il paese di partenza e le medie dei gruppi", async () => {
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
  assert.equal(defaultPeer(points), "EL");
  const third = must(groupMeans(points, 8), "terzi");
  assert.ok(Math.abs(third.high - 20.9842) < 0.001 && Math.abs(third.low - 23.0485) < 0.001, JSON.stringify(third));
  const half = must(groupMeans(points, 13), "metà");
  assert.ok(half.high > half.low, "con le metà l'ordine si inverte");
  const fr = must(pairTexts(translator({}), "it-IT", snapshots, "FR"), "Francia");
  assert.equal(fr["sd-pair-peer-name"], "Francia");
  assert.equal(fr["sd-pair-peer-debt"], "debito 115,7\u00a0€");
  assert.equal(fr["sd-pair-peer-value"], "21,9\u00a0€");
  const ie = must(pairTexts(translator(EN), "en-GB", snapshots, "IE"), "Ireland");
  assert.equal(ie["sd-pair-peer-name"], "Ireland");
  assert.match(must(ie["sd-pair-peer-value"], "value"), /27\.7/);
  // La media semplice dei 26 paesi non cambia con il paese scelto.
  assert.equal(Math.round(meanSaving(points) * 10) / 10, 21);
  assert.equal(fr["sd-pair-mean-value"], "21,0\u00a0€");
  assert.equal(ie["sd-pair-mean-value"], "€21.0");
  assert.equal(pairTexts(translator({}), "it-IT", snapshots, "IT"), null);
  assert.equal(pairTexts(translator({}), "it-IT", snapshots, "XX"), null);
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
    "Nel 2025 non emerge un legame chiaro nei 26 paesi UE con dati disponibili. Ogni 100\u00a0€ di PIL, famiglie e imprese hanno risparmiato 5,8\u00a0€ in Grecia e 21,2\u00a0€ in Italia."
  );
  assert.equal(
    en["sd-lead"],
    "In 2025, the 26 EU countries with available data showed no clear pattern. Households and firms saved €5.8 per €100 of GDP in Greece and €21.2 in Italy."
  );
  // Domanda 2: il saldo B9 detto come prestito; il segno dell'estero è spiegato nella sua riga.
  assert.equal(it["sd-italy-question"], "In Italia, chi ha risparmi da prestare e chi prende in prestito?");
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

void test("il debito pubblico delle famiglie: sei anni, da 178,8 a 365,3 miliardi, colonne da zero", async () => {
  const snapshots = await data();
  const held = must(householdsHolding(snapshots.debt), "anni");
  assert.deepEqual(
    held.map(item => item.year),
    [2020, 2021, 2022, 2023, 2024, 2025]
  );
  const it = must(savingsDebtTexts(translator({}), "it-IT", snapshots), "scritte");
  assert.equal(it["sd-held-value"], "365,3\u00a0mld\u00a0€");
  assert.equal(it["sd-held-note"], "Sono 11,8\u00a0€ ogni 100\u00a0€ di debito pubblico. A fine 2020 erano 6,9\u00a0€.");
  assert.equal(it["sd-held-1-value"], "178,8");
  // La stessa cifra della pila delle famiglie nella domanda dopo.
  assert.equal(it["sd-pile-4-name"], "Famiglie italiane");
  assert.equal(it["sd-pile-4-value"], "11,8\u00a0€");
  const heights = must(savingsDebtHeights(snapshots), "altezze");
  assert.equal(heights["sd-held-6"], "100%");
  assert.equal(heights["sd-held-1"], "49%");
  const { compositionTotals, ...rest } = snapshots.debt;
  assert.equal(householdsHolding({ ...rest, compositionTotals: compositionTotals.slice(1) }), null);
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
