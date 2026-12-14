import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { savingsTexts } from "../src/site/savings-model.ts";
import { numberFormat } from "../src/site/text.ts";
import { isInflationSnapshot, isWealthSnapshot, type InflationSnapshot, type WealthSnapshot } from "../src/site/types.ts";

// /risparmi, revisione dell'anteprima (14 dicembre 2026): la media sola si leggeva come il conto di una
// famiglia qualsiasi. La frase d'apertura dice insieme la media di tutte le famiglie, quella della metà
// con meno patrimonio e quella del 10% con più patrimonio; le barre dicono che sono medie di gruppo e su
// che cosa è fatta la fila (il patrimonio netto); che quanto ha la famiglia tipica non si sa resta scritto.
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

void test("le barre dicono che sono medie di gruppo e che la fila è per patrimonio netto; la famiglia tipica resta ignota", async () => {
  for (const [page, basis, mean, typical] of [
    ["../public/risparmi.html", "100 famiglie in fila per patrimonio netto", "Media di tutte le famiglie", "la fonte non dice quanto ha la famiglia tipica"],
    ["../public/en/risparmi.html", "100 households in a row by net wealth", "Mean of all households", "typical"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(html.split(basis).length - 1, 2, `${page}: la fila, nelle domande 1 e 4`);
    assert.equal(html.split(`<span class="scale-bar-name">${mean}</span>`).length - 1, 2, `${page}: la media di tutte`);
    assert.ok(html.includes(typical), `${page}: la famiglia tipica non si conosce`);
    assert.equal((html.match(/chart-axis-title">[^<]*(media del gruppo|group mean)/g) ?? []).length, 2, `${page}: assi`);
  }
});
