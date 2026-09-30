import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { siteSource } from "../scripts/site-modules.ts";
import { isAnalysesSnapshot, type AnalysesSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { EN } from "../src/site/i18n/en.ts";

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
// scritta dal codice (autorizzato, pagato nell'anno, rimasto sulla carta) prima delle tessere:
// prima il titolo era «Previsto, autorizzato, pagato.» e la risposta stava in fondo alla scheda.
void test("il titolo di /previsto-e-speso è la domanda del menu, e la risposta viene prima delle tessere", async () => {
  const question = "Quanto era previsto e quanto è uscito davvero?";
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
    const answer = html.indexOf('<b id="execution-answer"></b>');
    assert.ok(answer > 0, `${page}: la frase-risposta la scrive il codice dai dati`);
    assert.ok(answer < html.indexOf('id="execution-summary"'), `${page}: la risposta viene prima delle tessere`);
  }
  // Il pagato della frase è quello della terza tessera, di sola competenza: con gli arretrati la
  // sottrazione che il lettore fa a mente non tornerebbe con il «rimasto sulla carta».
  const execution = await readFile(new URL("../src/site/app/execution.ts", import.meta.url), "utf8");
  assert.match(
    execution,
    /aveva autorizzato \$\{formatBillions\(out\.definitive\)\} di spese e nell’anno ne ha pagati \$\{formatBillions\(out\.paidCompetence\)\}/
  );
  assert.doesNotMatch(execution, /ha speso/, "le spese autorizzate non sono spese fatte");
});
