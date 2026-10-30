import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeBreakdownRows, parseDelimited, SOURCE_CODES } from "../scripts/sync-state-account.ts";
import { siteSource } from "../scripts/site-modules.ts";
import { ScriptError, SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { isStateAccountSnapshot } from "../src/site/types.ts";
import type { AccountAmounts, AccountDetails, StateAccountRow, StateAccountSnapshot } from "../src/site/types.ts";

function closeEnough(left: number, right: number): boolean {
  return Math.abs(left - right) <= Math.max(1, Math.abs(left) * 1e-10);
}

// Le due voci di missione (pensioni, codice "025") su currentSpending e capitalSpending,
// sommate dal secondo livello di dettaglio: usata solo dal test sulla continuità delle serie.
function missionValue(row: StateAccountRow, missionCode: string): number {
  return (["currentSpending", "capitalSpending"] as const)
    .flatMap(group => Object.values(row.deepDetails[group]).flat())
    .filter(item => item.code === missionCode)
    .reduce((sum, item) => sum + item.value, 0);
}

async function readStateAccount(): Promise<StateAccountSnapshot> {
  const path = new URL("../public/data/state-account.json", import.meta.url);
  const raw: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isStateAccountSnapshot(raw)) throw new SnapshotShapeError(path.pathname, "forma inattesa per state-account.json");
  return raw;
}

void test("legge correttamente il CSV separato da punto e virgola", () => {
  assert.deepEqual(parseDelimited('"anno";"descrizione"\r\n"2025";"testo; con separatore"\r\n'), [
    ["anno", "descrizione"],
    ["2025", "testo; con separatore"]
  ]);
});

void test("una cella vuota negli importi ferma la lettura invece di diventare 0 €", () => {
  const header = "Esercizio Finanziario;Codice Titolo;Codice Macroaggregato;Macroaggregato;Previsioni Definitive CP";
  assert.equal(
    normalizeBreakdownRows(
      `${header}
2024;1;101;Redditi da lavoro dipendente;1000
`,
      "spending"
    )[0]?.value,
    1000
  );
  for (const empty of ["", "   ", '""']) {
    assert.throws(
      () =>
        normalizeBreakdownRows(
          `${header}
2024;1;101;Redditi da lavoro dipendente;${empty}
`,
          "spending"
        ),
      (error: unknown) => error instanceof ScriptError && error.message.includes("Valore non numerico in Previsioni Definitive CP, anno 2024"),
      `cella ${JSON.stringify(empty)}`
    );
  }
  // Una riga più corta dell'intestazione: la cella non c'è proprio.
  assert.throws(
    () =>
      normalizeBreakdownRows(
        `${header}
2024;1;101;Redditi da lavoro dipendente
`,
        "spending"
      ),
    /Valore non numerico/
  );
});

void test("lo snapshot del conto usa solo serie ufficiali e riconcilia i totali", async () => {
  const account = await readStateAccount();
  assert.deepEqual(
    account.source.datasets.map(source => source.code),
    Object.values(SOURCE_CODES)
  );
  assert.equal(must(account.series[0], "account.series[0]").year, account.coverage.startYear);
  assert.equal(must(account.series.at(-1), "account.series.at(-1)").year, account.coverage.latestActualYear);
  assert.ok(account.series.length >= 20);

  for (const source of account.source.datasets) {
    assert.match(new URL(source.apiUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
    assert.match(new URL(source.resourceUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
  }

  for (const { actual, budget, details, year } of account.series) {
    // budget è nullo negli anni senza riga di Legge di Bilancio: filter(Boolean) non
    // restringe il tipo, un predicato sì.
    for (const values of [actual, budget].filter((row): row is AccountAmounts => row !== null)) {
      assert.ok(closeEnough(values.netBalance, values.finalRevenue - values.finalSpending));
      assert.ok(closeEnough(values.finalSpending, values.currentSpending + values.capitalSpending));
      assert.ok(closeEnough(values.finalRevenue, values.taxRevenue + values.nonTaxRevenue + values.assetSaleRevenue));
      assert.ok(closeEnough(values.primaryBalance, values.netBalance + values.interestSpending), `saldo primario non riconciliato per il ${year}`);
    }
    assert.ok(
      closeEnough(
        details.taxRevenue.reduce((sum, item) => sum + item.value, 0),
        actual.taxRevenue
      )
    );
    assert.ok(
      closeEnough(
        details.otherRevenue.reduce((sum, item) => sum + item.value, 0),
        actual.nonTaxRevenue + actual.assetSaleRevenue
      )
    );
    assert.ok(
      closeEnough(
        details.currentSpending.reduce((sum, item) => sum + item.value, 0),
        actual.currentSpending
      )
    );
    assert.ok(
      closeEnough(
        details.capitalSpending.reduce((sum, item) => sum + item.value, 0),
        actual.capitalSpending
      )
    );
  }

  for (const { details, deepDetails } of account.series) {
    const detailGroups = ["taxRevenue", "otherRevenue", "currentSpending", "capitalSpending"] as const satisfies readonly (keyof AccountDetails)[];
    for (const parent of detailGroups) {
      for (const item of details[parent].filter(value => !value.inferred && deepDetails[parent][value.code])) {
        const childTotal = must(deepDetails[parent][item.code], `${parent}/${item.code}`).reduce((sum, child) => sum + child.value, 0);
        assert.ok(closeEnough(childTotal, item.value), `${parent}/${item.code} non riconciliato`);
      }
    }
  }
});

void test("la home espone le quattro domande e le sole pagine già pubblicate", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  for (const id of ["conti", "da-finanziare", "dove-vanno", "da-dove-arrivano", "sempre-cosi", "home-history-chart"])
    assert.match(html, new RegExp(`id="${id}"`));
  // Il carosello e il diagramma di flusso sono usciti con la home A2.
  assert.doesNotMatch(html, /data-question-carousel|id="account-sankey"/);
  // Le bolle dei movimenti insoliti sono uscite dalla home: un punteggio del portale che non si
  // leggeva in una volta sola. Sotto il conto resta «Un dato, tanti anni».
  assert.doesNotMatch(html, /id="movimenti"|home-anomalies/);
  assert.match(html, /<footer data-footer>/);
  assert.doesNotMatch(html, /data-catalog-theme/);
});

// La barra di navigazione è un componente unico renderizzato dal modulo del menu: ogni pagina
// pubblicata espone solo il placeholder, e le voci del menu vivono in NAV_LINKS.
void test("l'header è un componente unico e il menu porta alle pagine pubblicate", async () => {
  for (const page of ["index.html", "pensioni.html", "debito-pubblico.html", "ricchezza.html", "le-mie-tasse.html", "catalogo.html"]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.match(
      html,
      /<header class="site-header" data-source="(mef|eurostat|bancaditalia|finanze)">/,
      `${page} deve usare il placeholder dell'header (app.js lo riscrive; dentro c'è solo il menu statico per i crawler)`
    );
  }
  const app = siteSource();
  for (const target of ["/le-mie-tasse", "/pensioni", "/debito-pubblico", "/ricchezza"]) {
    assert.ok(app.includes(`"${target}"`), `NAV_LINKS deve includere ${target}`);
  }
  assert.ok(app.includes('href="${localHref("/catalogo")}"'), "il footer condiviso deve linkare il catalogo (sotto /en in inglese)");
  assert.doesNotMatch(app, /NAV_LINKS[^;]*\/analisi/s, "il menu non deve linkare Analisi finché non è pubblicata");
});

// Catalogo e atlante vivono in una pagina dedicata: la home non deve più contenerli
// né linkarli dalla barra di navigazione (il footer sì).
void test("catalogo e atlante stanno nella pagina dedicata, non in home", async () => {
  const home = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(home, /id="dataset-grid"/);
  assert.doesNotMatch(home, /id="atlas-grid"/);
  assert.doesNotMatch(home, /href="#catalogo"/);
  assert.doesNotMatch(home, /href="#atlante"/);
  const catalog = await readFile(new URL("../public/catalogo.html", import.meta.url), "utf8");
  assert.match(catalog, /id="dataset-grid"/);
  assert.match(catalog, /id="atlas-grid"/);
  // Nel catalogo A2 la lettura è dichiarata per ciascuno snapshot, non come data unica.
  assert.match(catalog, /id="controllo"/);
  assert.match(catalog, /Fonte, data di lettura e pagine/);
  assert.match(catalog, /Letto il \d/);
  assert.match(catalog, /id="dataset-dialog"/);
});

// Analisi e la sezione "Argomenti" non sono ancora pubblicate: le pagine restano nel
// repository ma nessuna pagina deve linkarle, altrimenti tornano raggiungibili per sbaglio.
void test("nessuna pagina pubblicata rimanda ad Analisi o alla sezione Argomenti", async () => {
  for (const page of ["index.html", "pensioni.html", "debito-pubblico.html", "ricchezza.html", "le-mie-tasse.html", "catalogo.html"]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), "utf8");
    assert.doesNotMatch(html, /href="[^"]*\/analisi(\.html)?"/, `${page} non deve linkare Analisi`);
    assert.doesNotMatch(html, /href="[^"]*#temi"/, `${page} non deve linkare la sezione Argomenti`);
    assert.doesNotMatch(html, /id="temi"/, `${page} non deve contenere la sezione Argomenti`);
  }
});

void test("la pagina delle analisi espone il mazzo di domande e il pannello interattivo", async () => {
  const html = await readFile(new URL("../public/analisi.html", import.meta.url), "utf8");
  assert.match(html, /id="analisi"/);
  assert.match(html, /id="analysis-year"/);
  assert.match(html, /id="driver-measure"/);
  assert.match(html, /id="driver-list"/);
  assert.doesNotMatch(html, /id="pension-chart"/);
  assert.doesNotMatch(html, /id="interest-chart"/);
  assert.match(html, /id="analysis-deck"/);
  assert.match(html, /id="analysis-playground"/);
});

void test("le prime analisi riconciliano variazioni, previdenza e interessi", async () => {
  const account = await readStateAccount();

  for (let index = 1; index < account.series.length; index += 1) {
    const row = must(account.series[index], `account.series[${index}]`);
    const previous = must(account.series[index - 1], `account.series[${index - 1}]`);
    const spendingDelta = (["currentSpending", "capitalSpending"] as const)
      .flatMap(group => {
        const current = new Map(row.details[group].map(item => [`${group}:${item.code}`, item.value] as const));
        const prior = new Map(previous.details[group].map(item => [`${group}:${item.code}`, item.value] as const));
        return [...new Set([...current.keys(), ...prior.keys()])].map(key => (current.get(key) ?? 0) - (prior.get(key) ?? 0));
      })
      .reduce((sum, value) => sum + value, 0);
    assert.ok(closeEnough(spendingDelta, row.actual.finalSpending - previous.actual.finalSpending));

    const currentTax = new Map(row.details.taxRevenue.map(item => [item.code, item.value] as const));
    const priorTax = new Map(previous.details.taxRevenue.map(item => [item.code, item.value] as const));
    const taxDelta = [...new Set([...currentTax.keys(), ...priorTax.keys()])].reduce(
      (sum, key) => sum + (currentTax.get(key) ?? 0) - (priorTax.get(key) ?? 0),
      0
    );
    const otherDelta = row.actual.nonTaxRevenue + row.actual.assetSaleRevenue - (previous.actual.nonTaxRevenue + previous.actual.assetSaleRevenue);
    assert.ok(closeEnough(taxDelta + otherDelta, row.actual.finalRevenue - previous.actual.finalRevenue));
    assert.ok(Number.isFinite(row.actual.interestSpending));
    assert.ok(Number.isFinite(row.actual.primaryBalance));
    assert.ok(Number.isFinite(row.actual.netBalance));
  }

  const pensionSeries = account.series.map(row => ({ year: row.year, value: missionValue(row, "025") })).filter(item => item.value > 0);
  assert.equal(must(pensionSeries[0], "pensionSeries[0]").year, 2008);
  assert.ok(must(pensionSeries.at(-1), "pensionSeries.at(-1)").value > 100_000_000_000);
});

void test("le rettifiche tra file MEF nel dettaglio entrate tributarie riconciliano per categoria", async () => {
  const account = await readStateAccount();
  for (const row of account.series) {
    const deep = row.deepDetails.taxRevenue;
    for (const [code, items] of Object.entries(deep)) {
      const official = row.details.taxRevenue.find(item => item.code === code);
      if (!official || !items.length) continue;
      const rawSum = items.reduce((sum, item) => sum + item.value, 0);
      assert.ok(closeEnough(rawSum, official.value), `${row.year} categoria ${code}: somma grezza ${rawSum} non riconcilia con ${official.value}`);
    }
  }
});

void test("il dettaglio IRPEF assente non viene pubblicato come completo oltre il cambio di classificazione", async () => {
  const account = await readStateAccount();
  for (const year of [2022, 2023]) {
    const row = must(
      account.series.find(item => item.year === year),
      `rendiconto ${year}`
    );
    assert.equal(row.deepDetailsUnavailable?.taxRevenue?.["1"], "missing-source-values");
    assert.equal(row.deepDetails.taxRevenue["1"], undefined);
    assert.ok(row.actual.taxRevenue > 100_000_000_000);
  }
  const latest = must(account.series.at(-1), "ultimo rendiconto");
  const irpef = must(
    latest.deepDetails.taxRevenue["1"]?.find(item => item.code === "irpef"),
    "IRPEF ultimo rendiconto"
  );
  assert.equal(irpef.label, "Imposta sul reddito delle persone fisiche");
  assert.ok(irpef.value > 100_000_000_000);
});
