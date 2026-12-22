import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { TAX_ITEM_DATASETS, buildTaxItems, syncTaxItems, taxItemUrl, validateTaxItems } from "../scripts/sync-tax-items.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { lastObservedUntil } from "../src/site/tax-burden-model.ts";
import { taxComposition, taxItemTable, taxItemTexts, taxItemWidths } from "../src/site/tax-items-model.ts";
import { TAX_ITEM_KEYS, isComeVaSnapshot, isTaxItemsSnapshot, type TaxItemsSnapshot } from "../src/site/types.ts";

// Le voci di tasse e contributi (/pressione-fiscale, «Di che cosa sono fatti i 42,9 €?»).
const HEADER = "DATAFLOW,LAST UPDATE,freq,unit,sector,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
const csv = (rows: readonly (readonly [string, number, number])[]): string =>
  [HEADER, ...rows.map(([geo, year, value]) => `ESTAT:X(1.0),05/11/26 23:00:00,A,PC_GDP,S13,X,${geo},${String(year)},${String(value)},,`)].join("\n");
const EU = "EU27_2020";
const both = (italy: number, eu: number): string =>
  csv([
    ["IT", 2023, italy],
    ["IT", 2024, italy],
    [EU, 2023, eu],
    [EU, 2024, eu]
  ]);
const FAKE = { total: both(40, 38), contributions: both(12, 14), personal: both(13, 9), vat: both(6, 7), corporate: both(2, 3) } as const;
const WHEN = "2026-12-22T00:00:00.000Z";

function published(): TaxItemsSnapshot {
  const payload: unknown = JSON.parse(readFileSync(new URL("../public/data/tax-items.json", import.meta.url), "utf8"));
  assert.ok(isTaxItemsSnapshot(payload));
  return payload;
}

void test("voci: ordinate dalla più grande in Italia, il resto è il totale meno le voci e sta in fondo", () => {
  const composition = must(taxComposition(buildTaxItems(FAKE, WHEN)), "composizione");
  assert.deepEqual(composition.parts, [
    { key: "personal", italy: 13, eu: 9 },
    { key: "contributions", italy: 12, eu: 14 },
    { key: "vat", italy: 6, eu: 7 },
    { key: "corporate", italy: 2, eu: 3 },
    { key: "rest", italy: 7, eu: 5 }
  ]);
  const texts = must(taxItemTexts(translator({}), "it-IT", buildTaxItems(FAKE, WHEN)), "scritte");
  assert.equal(texts["tax-items-question"], "Di che cosa sono fatti i 40,0\u00a0€?");
  assert.equal(texts["tax-items-value"], "13,0\u00a0€");
});

void test("voci: una voce mancante, un anno saltato o voci sopra il totale fermano lo snapshot", () => {
  assert.throws(() => buildTaxItems({ ...FAKE, vat: HEADER }, WHEN));
  assert.throws(
    () =>
      buildTaxItems(
        {
          ...FAKE,
          vat: csv([
            ["IT", 2022, 6],
            ["IT", 2024, 6],
            [EU, 2023, 7],
            [EU, 2024, 7]
          ])
        },
        WHEN
      ),
    /Manca un anno/
  );
  assert.throws(
    () =>
      buildTaxItems(
        {
          ...FAKE,
          vat: csv([
            ["IT", 2022, 6],
            ["IT", 2023, 6],
            [EU, 2023, 7],
            [EU, 2024, 7]
          ])
        },
        WHEN
      ),
    /non ha tutte le voci/
  );
  assert.throws(() => buildTaxItems({ ...FAKE, personal: both(30, 9) }, WHEN), /superano il totale/);
});

void test("voci: la sincronizzazione chiede solo l'API di Eurostat e una risposta non valida non scrive", async () => {
  const hosts: string[] = [];
  const fetchImpl: typeof fetch = input => {
    hosts.push(new URL(input instanceof Request ? input.url : input).hostname);
    return Promise.resolve(new Response(HEADER));
  };
  await assert.rejects(syncTaxItems(fetchImpl, "/nonexistent/tax-items.json"));
  assert.deepEqual(new Set(hosts), new Set(["ec.europa.eu"]));
});

void test("voci: lo snapshot pubblicato è valido, le cifre scritte sommano al totale e le larghezze sono sulla stessa scala", () => {
  const data = published();
  validateTaxItems(data);
  for (const key of TAX_ITEM_KEYS) {
    const dataset = must(
      data.source.datasets.find(item => item.id === key),
      key
    );
    assert.equal(dataset.apiUrl, taxItemUrl(key));
    assert.ok(dataset.apiUrl.includes(`.${TAX_ITEM_DATASETS[key].item}.`));
  }
  const composition = must(taxComposition(data), "composizione");
  for (const geo of ["italy", "eu"] as const)
    assert.equal(
      Math.round(composition.parts.reduce((sum, part) => sum + part[geo], 0) * 10),
      Math.round(composition[geo] * 10),
      `${geo}: le parti fanno il totale`
    );
  const widths = must(taxItemWidths(data), "larghezze");
  const share = (key: string): number => Number.parseFloat(must(widths[key], key));
  const first = must(composition.parts[0], "prima voce");
  composition.parts.forEach((part, index) => {
    const at = `tax-item-${String(index + 1)}`;
    for (const [name, value] of [
      ["it", part.italy],
      ["eu", part.eu]
    ] as const) {
      assert.ok(share(`${at}-${name}`) <= 100);
      assert.ok(Math.abs(share(`${at}-${name}`) / share("tax-item-1-it") - value / first.italy) < 0.01, `${part.key} ${name}`);
    }
  });
  for (const [t, locale] of [
    [translator({}), "it-IT"],
    [translator(EN), "en-GB"]
  ] as const) {
    const all = Object.values(must(taxItemTexts(t, locale, data), "scritte")).join(" ");
    assert.doesNotMatch(all, /perché|because|\bpunti\b|\bpoints\b|% del PIL|% of GDP/);
    assert.equal(must(taxItemTable(t, locale, data), "tabella").rows.length, composition.parts.length + 1);
  }
});

void test("voci: il totale e le tasse sugli utili sono gli stessi di come-va.json, che la pagina mostra nelle altre domande", () => {
  const comeVa: unknown = JSON.parse(readFileSync(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(comeVa));
  const { taxes, corporateTaxes } = comeVa;
  const items = published();
  const refresh = "aggiorna insieme: npm run sync:come-va e npm run sync:tax-items";
  for (const [geo, key] of [
    ["IT", "italy"],
    [EU, "eu27"]
  ] as const)
    for (const [name, points, years, values] of [
      ["totale", items.items.total[key], taxes.years, taxes.series[geo]],
      ["società", items.items.corporate[key], corporateTaxes.years, corporateTaxes.series[geo === "IT" ? "IT" : "EU27_2020"]]
    ] as const) {
      const last = must(points.at(-1), `${name} ${geo}`);
      assert.equal(years[lastObservedUntil(values ?? [], years.length - 1)], String(last.year), `${name} ${geo}, ultimo anno: ${refresh}`);
      for (const { year, value } of points) assert.equal(values?.[years.indexOf(String(year))], value, `${name} ${geo} ${String(year)}: ${refresh}`);
    }
});
