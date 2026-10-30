// /previsto-e-speso sul modello A2: la derivazione delle tipologie di imposta in sync-analyses.ts, lo
// snapshot execution.json che la pagina legge e il modello src/site/execution-model.ts che ne scrive frasi,
// barre e tabelle. I casi sono quelli della consegna (docs/design/developer-handoff/acceptance.md,
// «Riscossione»; data-plan.md, «Esecuzione e riscossione»).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { aggregateCollectionStages, aggregateTaxTypes, reconcileTaxTypes, table } from "../scripts/sync-analyses.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { withLeads } from "../scripts/build-leads.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import {
  SHOWN_GAPS,
  categoryFigures,
  executionTables,
  executionTexts,
  executionWidths,
  historyFigures,
  revenueFigures,
  spendingFigures,
  taxTypeFigures
} from "../src/site/execution-model.ts";
import { isExecutionSnapshot, type ExecutionSnapshot } from "../src/site/types.ts";

const it = translator({});
const en = translator(EN);
const BILLION = 1e9;

async function snapshot(): Promise<ExecutionSnapshot> {
  const path = fileURLToPath(new URL("../public/data/execution.json", import.meta.url));
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isExecutionSnapshot(parsed)) throw new SnapshotShapeError(path, "execution.json fuori forma");
  return parsed;
}

const HEADER =
  '"Codice Titolo";"Titolo";"Codice Tipologia";"Tipologia";"Previsioni Iniziali CP";"Variazioni CP";"Previsioni Definitive CP";"Totale CP";"Versato CP";"Rimasto da Versare CP";"Rimasto da Riscuotere CP"';

// Tre articoli del Titolo I (due con lo stesso codice e nomi diversi, come fino al 2023) e uno del
// Titolo II, che non entra nelle tipologie.
const SAMPLE = [
  HEADER,
  '"1";"TITOLO I - ENTRATE TRIBUTARIE";"1";"Imposta sui redditi";"100.00";"0.00";"100.00";"95.00";"80.00";"10.00";"5.00"',
  '"1";"TITOLO I - ENTRATE TRIBUTARIE";"1";"Sostitutive";"20.00";"5.00";"25.00";"30.00";"25.50";"4.50";"0.00"',
  '"1";"TITOLO I - ENTRATE TRIBUTARIE";"1";"Imposta sui redditi";"10.00";"0.00";"10.00";"9.00";"9.00";"0.00";"0.00"',
  '"2";"TITOLO II - ENTRATE EXTRA-TRIBUTARIE";"121";"Entrate da recuperi";"7.00";"0.00";"7.00";"7.00";"7.00";"0.00";"0.00"'
].join("\n");

void test("le tipologie del Titolo I si raggruppano su codice e nome, e il riscosso è versato più rimasto da versare", () => {
  const groups = aggregateTaxTypes(table(SAMPLE));
  assert.equal(groups.length, 2, "stesso codice, nomi diversi: due tipologie");
  const income = must(
    groups.find(item => item.label === "Imposta sui redditi"),
    "imposta sui redditi"
  );
  assert.deepEqual(
    {
      articles: income.articles,
      definitive: income.definitive,
      paidToTreasury: income.paidToTreasury,
      awaitingTransfer: income.awaitingTransfer,
      collected: income.collected
    },
    { articles: 2, definitive: 110, paidToTreasury: 89, awaitingTransfer: 10, collected: 99 }
  );
  const stages = aggregateCollectionStages(table(SAMPLE));
  assert.deepEqual(
    stages.taxTypes.map(item => item.label),
    ["Imposta sui redditi", "Sostitutive"],
    "dalla previsione definitiva più alta"
  );
  assert.equal(
    stages.taxTypes.reduce((sum, item) => sum + item.articles, 0),
    3,
    "il Titolo II resta fuori"
  );
});

void test("se le tipologie non tornano al Titolo I lo snapshot non si scrive", () => {
  const stages = aggregateCollectionStages(table(SAMPLE));
  const title = must(
    stages.categories.find(item => item.code === "1"),
    "Titolo I"
  );
  const [first, ...rest] = stages.taxTypes;
  const broken = [{ ...must(first, "prima tipologia"), collected: must(first, "prima tipologia").collected + 1 }, ...rest];
  assert.throws(() => {
    reconcileTaxTypes(broken, title, "prova");
  }, SnapshotShapeError);
  assert.throws(() => {
    reconcileTaxTypes([], title, "prova");
  }, SnapshotShapeError);
  assert.throws(
    () => aggregateCollectionStages(table([HEADER, '"2";"TITOLO II";"121";"Entrate";"1.00";"0.00";"1.00";"1.00";"1.00";"0.00";"0.00"'].join("\n"))),
    SnapshotShapeError
  );
});

// Il CSV ufficiale BDAP 2025 salvato con la consegna (mockups/arena-a2/evidence): la derivazione dà le
// stesse 13 tipologie del file di prova, che però scrive gap = previsto − riscosso, con il segno opposto
// a quello della pagina.
void test("sul CSV ufficiale 2025 le 13 tipologie sono quelle della consegna, con il segno della pagina", async () => {
  const bytes = await readFile(new URL("../mockups/arena-a2/evidence/revenue-2025-source.csv", import.meta.url));
  const groups = aggregateTaxTypes(table(new TextDecoder("windows-1252").decode(bytes)));
  const evidence: unknown = JSON.parse(await readFile(new URL("../mockups/arena-a2/evidence/revenue-detail-2025.json", import.meta.url), "utf8"));
  assert.ok(typeof evidence === "object" && evidence !== null && "rows" in evidence && Array.isArray(evidence.rows));
  const rows: unknown[] = evidence.rows;
  assert.equal(groups.length, 13);
  assert.equal(
    groups.reduce((sum, item) => sum + item.articles, 0),
    515
  );
  for (const row of rows) {
    assert.ok(typeof row === "object" && row !== null && "code" in row && "gap" in row && "definitive" in row && typeof row.gap === "number");
    const group = must(
      groups.find(item => item.code === row.code),
      `tipologia ${String(row.code)}`
    );
    assert.equal(group.definitive, row.definitive);
    // La consegna: gap = previsto − riscosso. La pagina: riscosso − previsto.
    assert.ok(Math.abs(group.collected - group.definitive - -row.gap) < 0.01, `tipologia ${group.code}: segno convertito`);
  }
});

void test("execution.json: ogni anno le tipologie tornano ai totali del Titolo I, e nel 2025 sono 13 per 515 articoli", async () => {
  const data = await snapshot();
  for (const row of data.revenueCollection) {
    const title = must(
      row.categories.find(item => item.code === "1"),
      `Titolo I ${row.year}`
    );
    assert.ok(row.taxTypes.length > 0, `${row.year}: tipologie`);
    for (const key of ["definitive", "collected", "paidToTreasury", "awaitingTransfer", "initial"] as const)
      assert.ok(Math.abs(row.taxTypes.reduce((sum, item) => sum + item[key], 0) - title[key]) < 0.01, `${row.year}: ${key}`);
  }
  const latest = must(
    data.revenueCollection.find(row => row.year === 2025),
    "2025"
  );
  assert.equal(latest.taxTypes.length, 13);
  assert.equal(
    latest.taxTypes.reduce((sum, item) => sum + item.articles, 0),
    515
  );
  const definitive = latest.taxTypes.reduce((sum, item) => sum + item.definitive, 0);
  const collected = latest.taxTypes.reduce((sum, item) => sum + item.collected, 0);
  assert.equal(Math.round(definitive), 651_975_240_057);
  assert.ok(Math.abs(collected - 631_498_831_309.37) < 0.01, `riscosso ${String(collected)}`);
});

void test("le spese finali del 2025: iniziale, definitivo e pagato senza il rimborso dei prestiti", async () => {
  const figures = must(spendingFigures(await snapshot()), "spese 2025");
  assert.equal(figures.year, 2025);
  assert.equal(Math.round(figures.initial / 1e6), 915_769);
  assert.equal(Math.round(figures.definitive / 1e6), 941_566);
  assert.equal(Math.round(figures.paid / 1e6), 843_926);
  // La differenza sulle cifre stampate: 941,6 − 843,9.
  assert.equal(figures.unspent, 97.7 * BILLION);
  const texts = must(executionTexts(it, "it-IT", await snapshot()), "frasi");
  assert.equal(
    texts["exec-lead"],
    "Nel 2025, su 941,6\u00a0miliardi di euro autorizzati in via definitiva per le spese di quell’anno, lo Stato ne ha pagati 843,9 nello stesso anno. Il confronto esclude 40,3\u00a0miliardi pagati per impegni degli anni precedenti."
  );
  for (const text of Object.values(texts)) assert.doesNotMatch(text, /ha speso|ha incassato|evasion/i, text);
});

void test("la seconda domanda: la quota pagata è sul definitivo, ogni anno, sui valori pieni", async () => {
  const data = await snapshot();
  const history = must(historyFigures(data), "storia");
  assert.equal(history.rows.length, data.budgetExecution.length);
  for (const row of history.rows) assert.ok(row.share !== null && Math.abs(row.share - (row.paid / row.definitive) * 100) < 1e-9);
  assert.equal(history.latest.year, 2025);
  assert.ok(history.lowest.share <= history.latest.share && history.latest.share <= history.highest.share);
});

void test("i pagamenti per impegni precedenti cambiano l’esclusione visibile, non il pagato o la quota dell’anno", async () => {
  const data = await snapshot();
  const latest = must(data.budgetExecution.at(-1), "ultimo rendiconto");
  const changed: ExecutionSnapshot = {
    ...data,
    budgetExecution: data.budgetExecution.map(row =>
      row.year === latest.year ? { ...row, categories: row.categories.map(item => ({ ...item, paidResiduals: item.code === "1" ? BILLION : 0 })) } : row
    )
  };
  const before = must(executionTexts(it, "it-IT", data), "frasi originali");
  const after = must(executionTexts(it, "it-IT", changed), "frasi con residui diversi");
  assert.match(must(after["exec-lead"], "risposta"), /esclude 1,0\u00a0miliardi pagati per impegni degli anni precedenti/);
  assert.notEqual(after["exec-lead"], before["exec-lead"]);
  assert.equal(after["exec-paid-value"], before["exec-paid-value"], "i residui non entrano nel pagato in conto competenza");
  assert.equal(after["exec-history-value"], before["exec-history-value"], "la quota mantiene il numeratore in conto competenza");
});

void test("la terza domanda: pagato meno iniziale per ogni categoria tranne la 61, nei due versi", async () => {
  const data = await snapshot();
  const categories = must(categoryFigures(data), "categorie");
  const row = must(data.budgetExecution.at(-1), "2025");
  assert.equal(categories.rows.length, row.categories.filter(item => item.code !== "61").length);
  assert.ok(categories.rows.every(item => item.code !== "61"));
  for (const item of categories.rows) assert.ok(Math.abs(item.gap - (item.paid - item.initial)) < 1e-6, `${item.code}: sul bilancio iniziale`);
  assert.equal(categories.shown.length, SHOWN_GAPS);
  assert.ok(categories.shown.some(item => item.gap > 0) && categories.shown.some(item => item.gap < 0), "scarti nei due versi");
  // Superare l'iniziale non è superare il definitivo: nel 2025 nessuna categoria paga più del definitivo.
  assert.equal(categories.overDefinitive.length, 0);
  assert.equal(categories.headline.code, "10");
  const shownGaps = new Set(categories.shown.map(item => item.code));
  const smallest = Math.min(...categories.shown.map(item => Math.abs(item.gap)));
  assert.ok(
    categories.rows.filter(item => !shownGaps.has(item.code)).every(item => Math.abs(item.gap) <= smallest),
    "gli otto scarti più grandi"
  );
  const widths = must(executionWidths(data), "larghezze");
  categories.shown.forEach((item, index) => {
    const side = item.gap < 0 ? "negative" : "positive";
    const other = item.gap < 0 ? "positive" : "negative";
    assert.notEqual(widths[`exec-cat-${String(index + 1)}-${side}`], "0%");
    assert.equal(widths[`exec-cat-${String(index + 1)}-${other}`], "0%");
  });
});

void test("la quarta domanda: i titoli I, II e III, prestiti esclusi, con riscosso meno previsto", async () => {
  const revenue = must(revenueFigures(await snapshot()), "entrate");
  assert.deepEqual(
    revenue.titles.map(item => item.code),
    ["1", "2", "3"]
  );
  const [first] = revenue.titles;
  assert.equal(Math.round(must(first, "Titolo I").definitive), 651_975_240_057);
  assert.ok(Math.abs(must(first, "Titolo I").gap - (631_498_831_309.37 - 651_975_240_057)) < 0.01);
  assert.equal(Math.round(revenue.definitive / 1e8) / 10, 754.6);
  assert.equal(Math.round(revenue.collected / 1e8) / 10, 728.4);
});

void test("la quinta domanda: IVA e IRPEF sotto la previsione definitiva, altre voci sopra; otto nel grafico, tredici in tabella", async () => {
  const data = await snapshot();
  const taxes = must(taxTypeFigures(data), "tipologie");
  const gap = (official: string): number =>
    must(
      taxes.rows.find(item => item.official === official),
      official
    ).gap;
  assert.ok(gap("Imposta sul valore aggiunto") < 0);
  assert.ok(gap("Imposta sul reddito delle persone fisiche") < 0);
  assert.ok(gap("Imposte sostitutive di imposte sui redditi") > 0);
  assert.ok(gap("Registro e bollo") > 0);
  assert.equal(taxes.headline.official, "Imposta sul valore aggiunto");
  assert.equal(taxes.shown.length, SHOWN_GAPS);
  assert.equal(taxes.rows.length, 13);
  assert.ok(Math.abs(taxes.gap - (631_498_831_309.37 - 651_975_240_057)) < 0.01);
  const texts = must(executionTexts(it, "it-IT", data), "frasi");
  assert.equal(texts["exec-tax-value"], "−16,5\u00a0mld\u00a0€");
  assert.match(must(texts["exec-tax-note"], "nota"), /10,4\u00a0miliardi sotto la previsione/);
  assert.match(must(texts["exec-tax-note"], "nota"), /20,5\u00a0miliardi sotto la previsione definitiva/);
  assert.equal(
    texts["exec-tax-reconcile"],
    "Le 13 tipologie sommano 515 articoli del Titolo I e tornano ai suoi totali: 651.975.240.057\u00a0euro previsti in via definitiva e 631.498.831.309,37\u00a0euro riscossi."
  );
  const tables = must(executionTables(it, "it-IT", data), "tabelle");
  assert.equal(tables.taxTypes.rows.length, 13);
  assert.equal(tables.categories.rows.length, 20);
  assert.equal(tables.titles.rows.length, 3);
});

void test("le frasi in inglese e nell'HTML sono quelle del modello", async () => {
  const data = await snapshot();
  const english = must(executionTexts(en, "en-GB", data), "frasi inglesi");
  assert.equal(
    english["exec-lead"],
    "In 2025, the State paid €843.9\u00a0billion against €941.6\u00a0billion of definitive spending authorisations for that year. This comparison excludes €40.3\u00a0billion paid for commitments from previous years."
  );
  for (const [page, lang] of [
    ["../public/previsto-e-speso.html", "it"],
    ["../public/en/previsto-e-speso.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(withLeads(html, lang), html, `${page}: npm run build:leads`);
  }
});

void test("le note delle entrate spiegano un rapporto non calcolabile senza abbreviazioni, anche con totale non positivo", async () => {
  const data = await snapshot();
  for (const allTitles of [false, true]) {
    const changed = {
      ...data,
      revenueCollection: data.revenueCollection.map(row => ({
        ...row,
        categories: row.categories.map(item => (allTitles || item.code === "1" ? { ...item, definitive: 0 } : item))
      }))
    };
    const figures = must(revenueFigures(changed), "entrate con previsione nulla");
    const texts = must(executionTexts(it, "it-IT", changed), "frasi con previsione nulla");
    assert.equal(
      must(
        figures.titles.find(item => item.code === "1"),
        "imposte"
      ).share,
      null
    );
    if (allTitles) assert.equal(figures.share, null);
    const note = must(texts["exec-rev-note"], "nota");
    if (allTitles) assert.match(note, /Rapporto non calcolabile su una previsione non positiva/);
    assert.doesNotMatch(note, /n\.d\.|n\/a|NaN|Infinity/);
    assert.equal(texts["exec-rev-1-name"], "Imposte e tasse", "le categorie restano nel confronto degli scarti");
    assert.equal(texts["exec-rev-value"], must(executionTexts(it, "it-IT", data), "frasi originali")["exec-rev-value"]);
    assert.match(
      executionTables(it, "it-IT", changed)
        ?.titles.rows.map(row => row.join(" "))
        .join(" ") ?? "",
      /n\.d\./,
      "la tabella mantiene l'indicazione del dato non calcolabile"
    );
  }
});
