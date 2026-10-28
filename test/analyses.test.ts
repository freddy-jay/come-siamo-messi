import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { siteSource } from "../scripts/site-modules.ts";
import { gzipSync } from "node:zlib";
import { buildExecutionSnapshot } from "../scripts/sync-analyses.ts";
import { isAnalysesSnapshot, isExecutionSnapshot, type AnalysesSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { must } from "../src/site/errors.ts";

function closeEnough(left: number, right: number): boolean {
  return Math.abs(left - right) <= Math.max(1, Math.abs(left) * 1e-8);
}

const SNAPSHOT_PATH = fileURLToPath(new URL("../public/data/analyses.json", import.meta.url));

async function snapshot(): Promise<AnalysesSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(SNAPSHOT_PATH, "utf8"));
  if (!isAnalysesSnapshot(parsed)) {
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Snapshot analyses.json non nella forma attesa");
  }
  return parsed;
}

void test("lo snapshot esteso conserva fonti pubbliche e cronologia ufficiale", async () => {
  const data = await snapshot();
  assert.ok(data.source.datasets.length > 50);
  for (const source of data.source.datasets) {
    assert.match(new URL(source.apiUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
    assert.match(new URL(source.resourceUrl).hostname, /(^|\.)rgs\.mef\.gov\.it$/);
  }
  assert.ok(data.source.governments.every(url => new URL(url).hostname === "presidenza.governo.it"));
  assert.ok(data.governments.some(item => item.id === "meloni" && item.end === null));
});

void test("previsioni, variazioni e riscossione si riconciliano", async () => {
  const data = await snapshot();
  assert.ok(data.budgetExecution.length >= 10);
  assert.equal(data.budgetExecution.length, data.revenueCollection.length);

  for (const row of data.budgetExecution) {
    assert.ok(closeEnough(row.definitive, row.initial + row.variations));
    assert.ok(row.paidCompetence >= 0);
    assert.ok(
      closeEnough(
        row.categories.reduce((sum, item) => sum + item.definitive, 0),
        row.definitive
      )
    );
  }
  for (const row of data.revenueCollection) {
    assert.ok(closeEnough(row.definitive, row.initial + row.variations));
    assert.ok(closeEnough(row.collected, row.paidToTreasury + row.awaitingTransfer));
    assert.ok(closeEnough(row.assessed, row.collected + row.awaitingCollection));
  }
});

void test("le serie operative hanno grana e copertura utili", async () => {
  const data = await snapshot();
  assert.ok(data.monthly.years.length >= 2);
  for (const year of data.monthly.years) {
    assert.equal(new Set(year.months.map(item => item.month)).size, year.months.length);
    assert.ok(year.months.every(item => item.total >= 0 && item.missions.length > 0));
  }

  assert.ok(data.works.length >= 19);
  assert.ok(data.works.every(item => item.projectCount > 0 && item.topProjects.length > 0));
  assert.ok(data.territories.municipalities.length > 5_000);
  assert.ok(data.territories.municipalities.every(item => item.population > 0 && item.perCapita === item.total / item.population));
  assert.ok(data.territories.municipalities.every(item => item.percentile >= 0 && item.percentile <= 100));
});

void test("sanità, lavoro pubblico e fondi UE espongono serie coerenti", async () => {
  const data = await snapshot();
  assert.ok(data.health.series.length >= 10);
  assert.ok(data.health.regions.length >= 19);
  assert.ok(data.health.series.every(item => Number.isFinite(item.total) && item.total > 0));

  assert.ok(data.employment.series.length >= 10);
  assert.ok(data.employment.series.some(item => item.fullTime > 0 && item.hires > 0 && item.exits > 0));

  assert.ok(data.europeanFunds.years.length >= 8);
  for (const year of data.europeanFunds.years) {
    assert.ok(
      closeEnough(
        year.total,
        year.quarters.reduce((sum, item) => sum + item.total, 0)
      )
    );
  }
});

void test("l’interfaccia presenta una sola scena interattiva per tutte le domande", async () => {
  const app = siteSource();
  const [html, register] = await Promise.all([
    readFile(new URL("../public/analisi.html", import.meta.url), "utf8"),
    readFile(new URL("../analyses.md", import.meta.url), "utf8")
  ]);
  assert.match(html, /id="analysis-deck"/);
  assert.match(html, /id="analysis-playground"/);
  assert.doesNotMatch(html, /class="analysis-play-chart"/, "le schede fisse (pensioni, interessi) sono state spostate sulle rispettive pagine dedicate");
  const deckSource = app.slice(app.indexOf("const explorerQuestions = ["), app.indexOf("const deepDiveQuestions = ["));
  for (const id of ["budget", "taxes", "rigidity", "governments", "households"]) {
    assert.match(deckSource, new RegExp(`id: "${id}"`), `${id} deve far parte del mazzo minimo "Tocca a te"`);
  }
  assert.doesNotMatch(
    deckSource,
    /id: "anomalies"/,
    "anomalies non è una scheda del mazzo minimo di Analisi (e dal 30 settembre 2026 non è più neanche in home)"
  );
  for (const id of ["collection", "monthly", "employment", "eu", "future-pensions"]) {
    assert.doesNotMatch(app, new RegExp(`id: "${id}"`), `${id} non deve più esistere: accorpata o rimossa`);
  }
  for (const id of ["works", "territories", "health"]) {
    assert.doesNotMatch(deckSource, new RegExp(`id: "${id}"`), `${id} è un approfondimento a link diretto, non una scheda del mazzo minimo`);
    assert.match(app, new RegExp(`id: "${id}"`), `${id} deve restare raggiungibile in link diretto`);
  }
  assert.equal([...register.matchAll(/^### \d+\./gm)].length, 10);
});

// /previsto-e-speso apre con la domanda del menu, parola per parola, e con la frase-risposta
// scritta dal codice (pagato nell'anno su autorizzato) prima delle schede: prima il titolo era
// «Previsto, autorizzato, pagato.» e la risposta stava in fondo alla scheda.
void test("il titolo di /previsto-e-speso è la domanda del menu, e la risposta viene prima delle schede", async () => {
  const question = "Lo Stato spende davvero quello che mette in bilancio?";
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  assert.match(
    nav,
    new RegExp(`href: "/previsto-e-speso",[\\s\\S]{0,160}question: t\`${question.replace(/[?]/g, "\\?")}\``),
    "la domanda è quella di NAV_LINKS"
  );
  for (const [page, title] of [
    ["../public/previsto-e-speso.html", question],
    ["../public/en/previsto-e-speso.html", EN[question]]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: il titolo è la domanda del menu`);
    // La frase sta già nell'HTML (scripts/build-leads.ts, data-lead="execution"): test/leads.test.ts
    // controlla che sia quella che si ricava dallo snapshot.
    const answer = html.indexOf('<b data-lead="execution">');
    assert.ok(answer > 0, `${page}: la frase-risposta è nell'HTML, scritta dai dati`);
    assert.ok(answer < html.indexOf('id="spese-finali"'), `${page}: la risposta viene prima delle schede`);
  }
  // Le cifre della frase sono quelle di executionAnswerFigures, al decimo di miliardo: il pagato di
  // sola competenza, come la linea della prima scheda, e l'autorizzato. Nessuna differenza stampata.
  const model = await readFile(new URL("../src/site/execution-model.ts", import.meta.url), "utf8");
  assert.match(
    model,
    /lo Stato ha pagato \$\{compactMoney\(t, formatters, figures\.paid\)\} dei \$\{compactMoney\(t, formatters, figures\.authorised\)\} di spese che aveva autorizzato\./
  );
  const execution = await readFile(new URL("../src/site/app/execution.ts", import.meta.url), "utf8");
  for (const source of [model, execution]) assert.doesNotMatch(source, /ha speso/, "le spese autorizzate non sono spese fatte");
});

// executionAnswerFigures (le cifre della frase di /previsto-e-speso, al decimo di miliardo) e
// asShownCompact (il pannello «Voce per voce» di /analisi) fanno le differenze sulle cifre stampate, in
// ogni anno dello snapshot: sui valori pieni il 2025 dava 941,6 − 843,9 = «97,6», perché 97,64 si
// arrotonda per difetto mentre le due cifre si arrotondano per conto loro. Dal 28 ottobre 2026 la frase
// non stampa più la differenza, ma /analisi sì. Il modulo si carica in Node con un documento finto: la
// lingua della pagina la legge da <html lang> all'avvio.
void test("le differenze del rendiconto si fanno sulle cifre stampate", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true, writable: true });
  try {
    const { executionAnswerFigures, spendingExecutionTotals } = await import("../src/site/budget-totals.ts");
    const { formatBillions } = await import("../src/site/app/format.ts");
    const tenths = (text: string): number => Math.round(Number(text.replace(/[^\d,]/g, "").replace(",", ".")) * 10);
    const data = await snapshot();
    assert.ok(data.budgetExecution.length > 5, `anni letti: ${data.budgetExecution.length}`);
    for (const row of data.budgetExecution) {
      const figures = executionAnswerFigures(spendingExecutionTotals(row));
      const shown = [figures.authorised, figures.paid, figures.unspent].map(value => tenths(formatBillions(value)));
      assert.equal(
        must(shown[0], "autorizzato") - must(shown[1], "pagato"),
        shown[2],
        `${row.year}: ${formatBillions(figures.authorised)} − ${formatBillions(figures.paid)} = ${formatBillions(figures.unspent)}`
      );
    }
    // Il pannello «Voce per voce» fa la stessa sottrazione sulle cifre delle sue tappe, per il
    // totale e per ogni voce: «rimasto sulla carta» non dice 97,6 sotto una frase che dice 97,7.
    const { asShownCompact } = await import("../src/site/budget-totals.ts");
    const { formatCompactMoney } = await import("../src/site/app/format.ts");
    const shownNumber = (text: string): number =>
      Number(
        text
          .replace(/[^\d,−-]/g, "")
          .replace(",", ".")
          .replace("−", "-")
      );
    const unit = (text: string): number => (text.includes("mld") ? 1e9 : text.includes("mln") ? 1e6 : 1);
    const asEuro = (text: string): number => Math.round(shownNumber(text) * unit(text));
    for (const row of data.budgetExecution) {
      for (const item of [spendingExecutionTotals(row), ...row.categories.filter(category => category.definitive > 0)]) {
        const gap = asShownCompact(item.definitive) - asShownCompact(item.paidCompetence);
        // Con unità diverse (1,7 mld € − 320,7 mln €) il risultato si arrotonda di nuovo: si controlla
        // dove le tre cifre stanno nella stessa unità, che è il caso del totale.
        const units = [item.definitive, item.paidCompetence, gap].map(value => unit(formatCompactMoney(value)));
        if (new Set(units).size > 1) continue;
        assert.equal(
          asEuro(formatCompactMoney(gap)),
          asEuro(formatCompactMoney(item.definitive)) - asEuro(formatCompactMoney(item.paidCompetence)),
          `${row.year}: ${formatCompactMoney(item.definitive)} − ${formatCompactMoney(item.paidCompetence)} = ${formatCompactMoney(gap)}`
        );
      }
    }
    // Il caso che il lettore vede oggi, finché lo snapshot si ferma al 2025.
    const latestRow = must(data.budgetExecution.at(-1), "ultimo anno");
    if (latestRow.year === 2025)
      assert.equal(formatBillions(executionAnswerFigures(spendingExecutionTotals(latestRow)).unspent), `97,7\u00a0mld\u00a0€`, "2025: 941,6 − 843,9");
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

// /previsto-e-speso scarica execution.json, non analyses.json: il ritaglio deve essere proprio quello
// che sync-analyses.ts ne ricava, con le due pubblicazioni del rendiconto da citare e niente altro.
void test("execution.json è il ritaglio di analyses.json che legge /previsto-e-speso", async () => {
  const path = fileURLToPath(new URL("../public/data/execution.json", import.meta.url));
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isExecutionSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot execution.json non nella forma attesa");
  assert.deepEqual(parsed, buildExecutionSnapshot(await snapshot()));
  assert.deepEqual([...new Set(parsed.source.datasets.map(item => item.role))].sort(), ["budget-execution", "revenue-collection"]);
  // Nel budget di una pagina (60 KB compressi): con analyses.json intero erano 557 KB.
  assert.ok(gzipSync(JSON.stringify(parsed)).length < 60_000);
});

void test("/previsto-e-speso legge solo execution.json", () => {
  const app = siteSource();
  const init = must(/async function initializeExecution[\s\S]*?\n}\n/.exec(app)?.[0], "initializeExecution in app.ts");
  assert.deepEqual(
    [...init.matchAll(/"\/data\/([^"]+)"/g)].map(match => match[1]),
    ["execution.json"]
  );
});
