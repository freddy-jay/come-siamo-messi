// Gli export derivati devono contenere tutto l'elenco, anche quando il grafico mostra otto righe.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Download } from "playwright";
import { isComeVaSnapshot, isExecutionSnapshot } from "../../src/site/types.ts";
import { must } from "../../src/site/errors.ts";
import { csvRows } from "../csv-helpers.ts";
import { LANGS, check, startE2E } from "./harness.ts";

const run = await startE2E();

// Il browser condiviso è una connessione remota anche se gira sullo stesso computer:
// download.path() non è disponibile. saveAs funziona sia qui sia nel test isolato.
async function downloadedText(download: Download): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "csm-csv-"));
  try {
    const path = join(directory, "download.csv");
    await download.saveAs(path);
    return await readFile(path, "utf8");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

check(run, "CRE-23", "il CSV scaricabile contiene tutti i paesi e la crescita non arrotondata", async ({ open }) => {
  const data: unknown = JSON.parse(await readFile(new URL("../../public/data/come-va.json", import.meta.url), "utf8"));
  assert.ok(isComeVaSnapshot(data));
  const countries = data.geographies.filter(geo => /^[A-Z]{2}$/.test(geo));
  const common = data.gdp.quarters.map((_, index) => index).filter(index => countries.every(geo => data.gdp.series[geo]?.[index] != null));
  const from = must(common[0], "primo trimestre");
  const to = must(common.at(-1), "ultimo trimestre");
  for (const lang of LANGS) {
    const page = await open("/crescita", { lang });
    const holder = page.locator('[data-growth-table="countries"]');
    assert.equal(await holder.locator("a[download]").count(), 1, "il dettaglio offre un CSV derivato");
    const link = holder.locator("a[download]");
    const href = must(await link.getAttribute("href"), "indirizzo CSV");
    assert.match(href, /^data:text\/csv;charset=utf-8,/);
    await holder.evaluate(node => {
      const details = node.closest("details");
      if (details instanceof HTMLDetailsElement) details.open = true;
    });
    const downloading = page.waitForEvent("download");
    await link.click();
    const download = await downloading;
    const downloaded = await downloadedText(download);
    assert.equal(downloaded, decodeURIComponent(href.slice(href.indexOf(",") + 1)));
    const csv = decodeURIComponent(href.slice(href.indexOf(",") + 1)).replace(/^\ufeff/, "");
    const rows = csvRows(csv).slice(1);
    assert.equal(rows.length, countries.length);
    assert.equal(rows.length, await holder.locator("tbody tr").count());
    assert.deepEqual(rows.map(row => row[0]).sort(), [...countries].sort());
    for (const row of rows) {
      const values: readonly (number | null)[] = must(data.gdp.series[row[0] ?? ""], "serie paese");
      assert.equal(row[3], data.gdp.quarters[from]);
      assert.equal(row[4], data.gdp.quarters[to]);
      assert.equal(Number(row[5]), (must(values[to], "fine") / must(values[from], "inizio") - 1) * 100);
    }
  }
});

check(run, "PES-22", "il CSV scaricabile ha tutte le tipologie di imposta e importi in euro", async ({ open }) => {
  const data: unknown = JSON.parse(await readFile(new URL("../../public/data/execution.json", import.meta.url), "utf8"));
  assert.ok(isExecutionSnapshot(data));
  const year = must(data.budgetExecution.at(-1), "ultimo rendiconto").year;
  const source = must(
    data.revenueCollection.find(row => row.year === year),
    "entrate dello stesso anno"
  );
  for (const lang of LANGS) {
    const page = await open("/previsto-e-speso", { lang });
    const holder = page.locator('[data-execution-table="taxTypes"]');
    assert.equal(await holder.locator("a[download]").count(), 1, "il dettaglio offre il CSV delle tipologie, oltre alla fonte per articolo");
    const link = holder.locator("a[download]");
    const href = must(await link.getAttribute("href"), "indirizzo CSV");
    assert.match(href, /^data:text\/csv;charset=utf-8,/);
    await holder.evaluate(node => {
      const details = node.closest("details");
      if (details instanceof HTMLDetailsElement) details.open = true;
    });
    const downloading = page.waitForEvent("download");
    await link.click();
    const download = await downloading;
    const downloaded = await downloadedText(download);
    assert.equal(downloaded, decodeURIComponent(href.slice(href.indexOf(",") + 1)));
    const csv = decodeURIComponent(href.slice(href.indexOf(",") + 1)).replace(/^\ufeff/, "");
    const rows = csvRows(csv).slice(1);
    assert.equal(rows.length, source.taxTypes.length);
    assert.equal(rows.length, await holder.locator("tbody tr").count());
    for (const expected of source.taxTypes) {
      const row = must(
        rows.find(item => item[1] === expected.code),
        "tipologia esportata"
      );
      assert.equal(Number(row[0]), year);
      assert.equal(row[2], expected.label, "il nome resta quello ufficiale");
      assert.equal(Number(row[3]), expected.articles);
      assert.equal(Number(row[4]), expected.definitive);
      assert.equal(Number(row[5]), expected.collected);
      assert.equal(Number(row[6]), expected.collected - expected.definitive);
    }
    assert.match(csv.split(/\r?\n/)[0] ?? "", /EUR/);
  }
});
