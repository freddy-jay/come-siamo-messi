// Gli export mantengono tutte le righe e la precisione dello snapshot, non le otto righe del grafico.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { growthCsvFiles, type GrowthCsvFiles } from "../src/site/growth-model.ts";
import { executionTaxTypesCsv } from "../src/site/execution-model.ts";
import { serializeCsv, type CsvFile } from "../src/site/csv.ts";
import { must } from "../src/site/errors.ts";
import { translator } from "../src/site/leads.ts";
import { EN } from "../src/site/i18n/en.ts";
import { isComeVaSnapshot, isExecutionSnapshot } from "../src/site/types.ts";
import { csvRows } from "./csv-helpers.ts";

void test("CSV crescita: tutti i paesi, trimestri e governi; precisione piena e nessuno zero per dati mancanti", async () => {
  const data: unknown = JSON.parse(await readFile(new URL("../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(data));
  for (const [locale, t] of [
    ["it-IT", translator({})],
    ["en-GB", translator(EN)]
  ] as const) {
    const files: GrowthCsvFiles = must(growthCsvFiles(t, locale, data), "CSV crescita");
    const countries: readonly string[] = data.geographies.filter(geo => /^[A-Z]{2}$/.test(geo));
    const countryRows: readonly (readonly string[])[] = csvRows(serializeCsv(files.countries)).slice(1);
    assert.equal(countryRows.length, countries.length);
    assert.deepEqual(countryRows.map(row => row[0]).sort(), [...countries].sort());
    for (const row of countryRows) {
      const values: readonly (number | null)[] = must(data.gdp.series[row[0] ?? ""], "serie paese");
      const from = data.gdp.quarters.indexOf(row[3] ?? "");
      const to = data.gdp.quarters.indexOf(row[4] ?? "");
      assert.equal(Number(row[5]), (must(values[to], "fine") / must(values[from], "inizio") - 1) * 100);
    }
    // Dal trimestre di confronto in poi (le strisce della pagina partono da lì): quanto si produce in
    // più o in meno di allora, in %, senza arrotondare.
    const recovery = csvRows(serializeCsv(files.recovery)).slice(1);
    const base = data.gdp.quarters.indexOf("2008-Q1");
    assert.equal(recovery.length, data.gdp.quarters.length - base);
    assert.equal(recovery.at(-1)?.[0], "2008-Q1");
    const italy: readonly (number | null)[] = must(data.gdp.series["IT"], "Italia");
    for (const row of recovery) {
      const value: number | null | undefined = italy[data.gdp.quarters.indexOf(row[0] ?? "")];
      assert.equal(row[1], value == null ? "" : String((value / must(italy[base], "base")) * 100 - 100));
    }
    const governments = csvRows(serializeCsv(files.governments)).slice(1);
    assert.deepEqual(
      governments.map(row => row[0]),
      data.governments.map(row => row.name)
    );
    assert.equal(governments.at(-1)?.[4], data.governments.at(-1)?.end === null ? "1" : "0");
  }
});

void test("CSV riscossione: tutte le tipologie, nomi ufficiali e importi EUR senza arrotondarli ai miliardi", async () => {
  const data: unknown = JSON.parse(await readFile(new URL("../public/data/execution.json", import.meta.url), "utf8"));
  assert.ok(isExecutionSnapshot(data));
  const year = must(data.budgetExecution.at(-1), "ultimo anno").year;
  const source = must(
    data.revenueCollection.find(row => row.year === year),
    "entrate dell’anno"
  );
  for (const t of [translator({}), translator(EN)]) {
    const file: CsvFile = must(executionTaxTypesCsv(t, data), "CSV imposte");
    const rows: readonly (readonly string[])[] = csvRows(serializeCsv(file)).slice(1);
    assert.equal(rows.length, source.taxTypes.length);
    for (const expected of source.taxTypes) {
      const row = must(
        rows.find(item => item[1] === expected.code && item[2] === expected.label),
        "codice e nome ufficiale"
      );
      assert.deepEqual(row, [
        String(year),
        expected.code,
        expected.label,
        String(expected.articles),
        String(expected.definitive),
        String(expected.collected),
        String(expected.collected - expected.definitive)
      ]);
    }
    assert.ok(file.head.slice(4).every(label => label.includes("EUR")));
  }
});
