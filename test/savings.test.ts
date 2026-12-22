import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { realDeposits, savingsHeights, savingsTexts } from "../src/site/savings-model.ts";
import { numberFormat } from "../src/site/text.ts";
import { isInflationSnapshot, isWealthSnapshot, type InflationSnapshot, type WealthSnapshot } from "../src/site/types.ts";

// /risparmi, revisione dell'anteprima (14 dicembre 2026): la media sola si leggeva come il conto di una
// famiglia qualsiasi. La frase d'apertura dice insieme la media di tutte le famiglie, quella della metà
// con meno patrimonio e quella del 10% con più patrimonio; le barre dicono che sono medie di gruppo e su
// che cosa è fatta la fila (il patrimonio netto); che la mediana dei depositi non si conosce resta scritto.
async function snapshots(): Promise<{ wealth: WealthSnapshot; inflation: InflationSnapshot }> {
  const wealth: unknown = JSON.parse(await readFile(new URL("../public/data/wealth.json", import.meta.url), "utf8"));
  const inflation: unknown = JSON.parse(await readFile(new URL("../public/data/inflation.json", import.meta.url), "utf8"));
  if (!isWealthSnapshot(wealth) || !isInflationSnapshot(inflation)) throw new Error("snapshot non nella forma attesa");
  return { wealth, inflation };
}

void test("la frase d'apertura dice la media, la metà con meno patrimonio e il 10% con più patrimonio", async () => {
  const { wealth, inflation } = await snapshots();
  const it = must(savingsTexts(translator({}), "it-IT", wealth, inflation), "scritte");
  const group = (key: string): number => {
    const found = wealth.groups.find(item => item.key === key);
    return must(must(found, key).years.at(-1), `${key}: ultimo anno`).perHousehold.deposits ?? Number.NaN;
  };
  const euro = (value: number): string => `${numberFormat("it-IT", { maximumFractionDigits: 0 }).format(value)}\u00a0euro`;
  const lead = must(it["savings-lead"], "frase");
  assert.match(lead, /in media [\d.]+\u00a0euro per famiglia/);
  assert.ok(lead.includes(`${euro(group("b50"))} nella metà con meno patrimonio`), lead);
  assert.ok(lead.includes(`${euro(group("d10"))} nel 10% con più patrimonio`), lead);
  assert.match(must(it["savings-deposits-label"], "etichetta"), /: media di tutte le famiglie$/);
  const en = must(savingsTexts(translator(EN), "en-GB", wealth, inflation), "texts");
  assert.match(must(en["savings-lead"], "lead"), /in the half with the least wealth and .+ in the 10% with the most\.$/);
});

void test("le barre dicono che sono medie di gruppo e che la fila è per patrimonio netto; la mediana resta ignota", async () => {
  for (const [page, basis, mean, median] of [
    [
      "../public/risparmi.html",
      "100 famiglie in fila per patrimonio netto (quello che possiedono meno i debiti)",
      "Media di tutte le famiglie",
      "La fonte non dice quanti soldi in banca ha una famiglia a metà classifica"
    ],
    [
      "../public/en/risparmi.html",
      "100 households in a row by net wealth (what they own minus their debts)",
      "Mean of all households",
      "The source does not say how much money a household halfway up the ranking has in the bank"
    ]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(html.split(basis).length - 1, 1, `${page}: la fila, nella domanda 1`);
    assert.equal(html.split(`<span class="scale-bar-name">${mean}</span>`).length - 1, 1, `${page}: la media di tutte`);
    assert.ok(html.includes(median), `${page}: la mediana dei depositi non si conosce`);
    assert.equal((html.match(/chart-axis-title">[^<]*(media del gruppo|group mean)/g) ?? []).length, 1, `${page}: asse`);
  }
});

// Lettura alla cieca del 22 dicembre 2026: sette lettori su sette chiedevano perché i depositi scendono dopo
// il 2021. La risposta è un conto sulle due serie (euro correnti e indice dei prezzi), non una causa.
void test("la terza domanda confronta gli euro in banca e i prezzi, dall'anno più alto all'ultimo", async () => {
  const { wealth, inflation } = await snapshots();
  const real = must(realDeposits(wealth, inflation), "depositi reali");
  const texts = must(savingsTexts(translator({}), "it-IT", wealth, inflation), "scritte");
  const integer = numberFormat("it-IT", { maximumFractionDigits: 0 });
  const start = must(
    real.points.find(point => point.year === (real.peak.year === real.last.year ? real.first.year : real.peak.year)),
    "anno di partenza"
  );
  const index = (year: number): number => must(inflation.index[String(year)], `indice ${String(year)}`);
  const needed = (start.nominal * index(real.last.year)) / index(start.year);
  assert.equal(texts["savings-prices-before"], `${integer.format(start.nominal)}\u00a0€`);
  assert.equal(texts["savings-prices-after"], `${integer.format(real.last.nominal)}\u00a0€`);
  assert.equal(texts["savings-prices-needed"], `${integer.format(needed)}\u00a0€`);
  assert.match(must(texts["savings-prices-question"], "domanda"), new RegExp(`^Dal ${String(start.year)} al ${String(real.last.year)} `));
  assert.doesNotMatch(must(texts["savings-prices-note"], "nota"), /perché|a causa|spostat/i);
});

void test("le tre pile della ricchezza senza casa sommano a 100 e seguono le medie dei gruppi", async () => {
  const { wealth, inflation } = await snapshots();
  const texts = must(savingsTexts(translator({}), "it-IT", wealth, inflation), "scritte");
  const printed = (["bottom", "middle", "top"] as const).map(key =>
    Number(
      must(texts[`savings-rest-${key}-value`], key)
        .replace(/[^\d,]/g, "")
        .replace(",", ".")
    )
  );
  assert.equal(Math.round(printed.reduce((sum, value) => sum + value, 0) * 10), 1000);
  const heights = must(savingsHeights(wealth), "altezze");
  const last = must(wealth.series.at(-1), "ultimo periodo");
  const richest = must(
    must(
      wealth.groups.find(group => group.key === "d10"),
      "d10"
    ).years.at(-1),
    "ultimo anno"
  ).perHousehold;
  const { netWealth, housing } = last.perHousehold;
  const all =
    must(netWealth, "patrimonio") - must(housing, "case") + (must(last.mortgages, "mutui") * must(netWealth, "patrimonio")) / must(last.netWealth, "totale");
  const share = ((richest.netWealth - must(richest.housing, "case") + must(richest.mortgages, "mutui")) * 10) / all;
  assert.equal(heights["savings-rest-top"], `calc(${String(Math.round(share * 100) / 100)} * var(--coin))`);
});
