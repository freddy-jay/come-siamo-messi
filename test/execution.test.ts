// /previsto-e-speso sul modello A2: la derivazione delle tipologie di imposta in sync-analyses.ts, lo
// snapshot execution.json che la pagina legge e il modello src/site/execution-model.ts che ne scrive frasi,
// disegni e tabelle. I casi sono quelli della consegna (docs/design/developer-handoff/acceptance.md,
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
  SHOWN_TAXES,
  UNPAID_SIDE_TILES,
  unpaidOthers,
  unpaidFigures,
  assessedFigures,
  assessedTexts,
  assessedWidths,
  categoryFigures,
  executionClasses,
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

// Il CSV ufficiale BDAP 2025 salvato con la consegna (test/fixtures): la derivazione dà le
// stesse 13 tipologie del file di prova, che però scrive gap = previsto − riscosso, con il segno opposto
// a quello della pagina.
void test("sul CSV ufficiale 2025 le 13 tipologie sono quelle della consegna, con il segno della pagina", async () => {
  const bytes = await readFile(new URL("./fixtures/revenue-2025-source.csv", import.meta.url));
  const groups = aggregateTaxTypes(table(new TextDecoder("windows-1252").decode(bytes)));
  const evidence: unknown = JSON.parse(await readFile(new URL("./fixtures/revenue-detail-2025.json", import.meta.url), "utf8"));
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
  // La risposta è la quota pagata sul definitivo, sui valori pieni: 843,9 su 941,6.
  assert.ok(Math.abs(figures.share - (figures.paid / figures.definitive) * 100) < 1e-9);
  assert.equal(texts["exec-lead"], "Nel 2025, su 100 euro che lo Stato era autorizzato a spendere, ne ha pagati 89,6 entro l’anno.");
  assert.equal(texts["exec-paid-value"], "89,6\u00a0€");
  // Le due barre dicono i loro importi; il nome della barra è nell'HTML.
  assert.equal(texts["exec-paid-authorised"], "941,6\u00a0mld\u00a0€");
  assert.equal(texts["exec-paid-paid"], "843,9\u00a0mld\u00a0€");
  // La barra di 100: piena fino alla quota con un decimale, tratteggiata per quello che manca, e le due
  // cifre stampate fanno 100.
  const widths = must(executionWidths(await snapshot()), "larghezze");
  assert.equal(widths["exec-paid-fill"], "89.6%");
  assert.equal(widths["exec-paid-rest"], "10.4%");
  // Sotto il tratteggio, il non pagato nelle due misure: la stessa coppia chiude lo scontrino della seconda domanda.
  assert.equal(texts["exec-paid-rest"], "10,4\u00a0€ non pagati entro l’anno: 97,7\u00a0mld\u00a0€");
  for (const text of Object.values(texts)) assert.doesNotMatch(text, /ha speso|ha incassato|evasion/i, text);
});

void test("la quarta domanda: la quota pagata è sul definitivo, ogni anno, sui valori pieni", async () => {
  const data = await snapshot();
  const history = must(historyFigures(data), "storia");
  assert.equal(history.rows.length, data.budgetExecution.length);
  for (const row of history.rows) assert.ok(row.share !== null && Math.abs(row.share - (row.paid / row.definitive) * 100) < 1e-9);
  assert.equal(history.latest.year, 2025);
  assert.ok(history.lowest.share <= history.latest.share && history.latest.share <= history.highest.share);
  assert.equal(history.first.year, 2011);
  const texts = must(executionTexts(it, "it-IT", data), "frasi");
  assert.equal(texts["exec-history-value"], "Fra 81,6 e 90,2\u00a0€");
  assert.match(must(texts["exec-history-range"], "estremi"), /più basso è del 2020, 81,6\u00a0euro.*più alto del 2024, 90,2/);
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
  assert.equal(before["exec-later-value"], "40,3\u00a0mld\u00a0€");
  assert.equal(after["exec-later-value"], "1,0\u00a0mld\u00a0€");
  assert.equal(after["exec-lead"], before["exec-lead"], "i residui non entrano nella risposta");
  assert.equal(after["exec-paid-value"], before["exec-paid-value"], "i residui non entrano nel pagato in conto competenza");
  assert.equal(after["exec-history-value"], before["exec-history-value"], "la quota mantiene il numeratore in conto competenza");
});

void test("la terza domanda: i pagamenti dell’anno per le spese dell’anno e per quelle degli anni prima, su una scala da zero", async () => {
  const data = await snapshot();
  const spending = must(spendingFigures(data), "spese");
  const texts = must(executionTexts(it, "it-IT", data), "frasi");
  assert.equal(texts["exec-later-own"], texts["exec-paid-paid"], "la stessa cifra della prima domanda");
  assert.equal(texts["exec-later"], texts["exec-later-value"]);
  assert.equal(texts["exec-later-scale-high"], "900\u00a0mld\u00a0€");
  const widths = must(executionWidths(data), "larghezze");
  for (const [key, value] of [
    ["exec-later-own", spending.paid],
    ["exec-later", spending.paidResiduals]
  ] as const) {
    assert.ok(Math.abs(parseFloat(must(widths[key], key)) - (value / (900 * BILLION)) * 100) < 0.06, key);
  }
  // Quanto del non pagato di quest'anno si pagherà dopo non lo dice nessuna cifra: lo dice la riga.
  assert.match(must(texts["exec-later-aside"], "avvertenza"), /non i 97,7\u00a0mld\u00a0€ del 2025: .* prossimi rendiconti/);
  const { later } = must(executionTables(it, "it-IT", data), "tabelle");
  assert.equal(later.rows.length, data.budgetExecution.length);
  assert.deepEqual(later.rows[0], ["2025", "843,9", "40,3"]);
});

void test("la seconda domanda: il non pagato entro l’anno per categoria, tutte tranne la 61, in righe di scontrino che tornano al totale", async () => {
  const data = await snapshot();
  const categories = must(categoryFigures(data), "categorie");
  const spending = must(spendingFigures(data), "spese");
  const row = must(data.budgetExecution.at(-1), "2025");
  assert.equal(categories.rows.length, row.categories.filter(item => item.code !== "61").length);
  assert.ok(categories.rows.every(item => item.code !== "61"));
  for (const item of categories.rows) {
    assert.ok(Math.abs(item.unpaid - (item.definitive - item.paid)) < 1e-6, `${item.code}: definitivo meno pagato`);
    assert.ok(Math.abs(item.gap - (item.paid - item.initial)) < 1e-6, `${item.code}: lo scarto dal bilancio iniziale resta in tabella`);
  }
  // Il non pagato delle categorie torna a quello delle spese finali, sui valori pieni.
  const unpaid = categories.rows.reduce((sum, item) => sum + item.unpaid, 0);
  assert.ok(Math.abs(unpaid - (spending.definitive - spending.paid)) < 1, "somma del non pagato");
  // Nel 2025 nessuna categoria paga più del definitivo: nessuna fascia negativa da nascondere.
  assert.equal(categories.overDefinitive.length, 0);
  assert.equal(categories.headline.code, "4");
  assert.deepEqual(categories.tiles.lead.keys, ["4"]);
  assert.deepEqual(
    categories.tiles.side.slice(0, 4).map(tile => tile.keys),
    [["22"], ["1"], ["9"], ["23"]]
  );
  assert.equal(categories.tiles.side.length, UNPAID_SIDE_TILES);
  const tiled = categories.tiles.lead.value + categories.tiles.side.reduce((sum, tile) => sum + tile.value, 0);
  assert.ok(Math.abs(tiled - unpaid) < 1, "le righe sommano tutto il non pagato, senza riproporzionare");
  const texts = must(executionTexts(it, "it-IT", data), "frasi");
  // Lo scontrino è in euro ogni 100 autorizzati, la misura della prima domanda: il totale è quello che lì manca a 100.
  assert.equal(texts["exec-unpaid-value"], "4,0\u00a0€");
  assert.equal(texts["exec-unpaid-note"], "non pagati entro l’anno, ogni 100\u00a0euro autorizzati.");
  assert.equal(texts["exec-unpaid-total"], "10,4\u00a0€");
  assert.equal(texts["exec-unpaid-total-amount"], "97,7\u00a0mld\u00a0€");
  assert.equal(texts["exec-paid-rest"], "10,4\u00a0€ non pagati entro l’anno: 97,7\u00a0mld\u00a0€");
  // Accanto a ogni riga l'importo in miliardi.
  assert.equal(texts["exec-unpaid-line-1-amount"], "37,4\u00a0mld\u00a0€");
  // Le barrette sono la loro parte del non pagato intero (la barra sotto il totale); la riga che somma le
  // categorie più piccole non ne ha.
  const barWidths = must(executionWidths(data), "larghezze");
  const whole = spending.definitive - spending.paid;
  assert.equal(barWidths["exec-unpaid-line-1"], `${String(Math.round((categories.tiles.lead.value / whole) * 1000) / 10)}%`);
  assert.equal(barWidths["exec-unpaid-line-6"], "0%");
  assert.equal(texts["exec-unpaid-line-6-name"], "Altre 15 categorie insieme");
  assert.equal(texts["exec-unpaid-more"], "Apri le altre 15 categorie");
  // Le cifre scritte tornano al totale scritto: la riga che somma le altre è quello che resta.
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map(line => texts[`exec-unpaid-line-${String(line)}-value`]),
    ["4,0", "2,1", "1,3", "1,0", "0,5", "1,5"]
  );
  const figures = unpaidFigures(categories, spending);
  const tenths = (value: number): number => Math.round(value * 10);
  assert.equal(
    figures.reduce((sum, value) => sum + tenths(value), 0),
    104
  );
  const rest = must(categories.tiles.side.at(-1), "altre categorie");
  assert.ok(
    Math.abs(must(figures.at(-1), "resto") - (rest.value / spending.definitive) * 100) <= 0.25,
    "il resto dista dal valore pieno al più un quarto di euro"
  );
  // Ogni altra riga è il suo non pagato sul totale autorizzato, al decimo.
  for (const [index, tile] of [categories.tiles.lead, ...categories.tiles.side.slice(0, -1)].entries()) {
    assert.equal(figures[index], Math.round((tile.value / spending.definitive) * 1000) / 10);
  }
  // Con una categoria sopra la sua autorizzazione lo scontrino non contiene tutto il non pagato: il resto
  // non assorbe niente, si scrive il valore arrotondato.
  const over = must(categories.rows.at(-1), "una categoria");
  assert.equal(
    must(unpaidFigures({ ...categories, overDefinitive: [over] }, spending).at(-1), "resto pieno"),
    Math.round((rest.value / spending.definitive) * 1000) / 10
  );
  assert.equal(texts["exec-unpaid-over"], "Nel 2025 nessuna delle 20 categorie ha pagato più della sua autorizzazione definitiva.");
  // Le barrette: ognuna lunga quanto il suo valore pieno sul non pagato intero; la riga che somma le
  // categorie più piccole non ha barretta.
  const widths = must(executionWidths(data), "larghezze");
  for (const [index, tile] of [categories.tiles.lead, ...categories.tiles.side].entries()) {
    const width = parseFloat(must(widths[`exec-unpaid-line-${String(index + 1)}`], "barretta"));
    const expected = tile.keys.length > 1 ? 0 : (tile.value / whole) * 100;
    assert.ok(Math.abs(width - expected) < 0.06, "la barretta è lunga quanto il valore pieno sul non pagato intero");
  }
  const classes = must(executionClasses(data), "classi");
  for (let index = 2; index <= UNPAID_SIDE_TILES; index += 1) assert.equal(classes[`exec-unpaid-line-${String(index)}`], "receipt-line");
  assert.equal(classes[`exec-unpaid-line-${String(UNPAID_SIDE_TILES + 1)}`], "receipt-line is-rest");
  // Le categorie sommate nell'ultima riga, una per una: sono quelle che la riga somma.
  const others = must(unpaidOthers(it, "it-IT", data), "altre categorie");
  assert.equal(others.length, rest.keys.length);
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
  const data = await snapshot();
  const texts = must(executionTexts(it, "it-IT", data), "frasi");
  assert.equal(texts["exec-rev-value"], "96,5\u00a0€");
  assert.equal(texts["exec-rev-forecast"], "754,6\u00a0mld\u00a0€");
  assert.equal(texts["exec-rev-collected"], "728,4\u00a0mld\u00a0€");
  // La barra di 100: 96,5 piena e 3,5 tratteggiata, come le cifre stampate.
  const widths = must(executionWidths(data), "larghezze");
  assert.equal(widths["exec-rev-fill"], "96.5%");
  assert.equal(widths["exec-rev-rest"], "3.5%");
  assert.equal(texts["exec-rev-rest"], "3,5\u00a0€ in meno del previsto: 26,2\u00a0mld\u00a0€");
});

void test("la sesta domanda: le due imposte con il riscosso più alto, ognuna sui suoi 100 euro previsti; tredici in tabella", async () => {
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
  assert.equal(taxes.rows.length, 13);
  assert.ok(Math.abs(taxes.gap - (631_498_831_309.37 - 651_975_240_057)) < 0.01);
  // Nel disegno le SHOWN_TAXES imposte con il riscosso più alto, dalla quota più bassa: la prima è la risposta.
  assert.equal(taxes.shown.length, SHOWN_TAXES);
  assert.deepEqual(
    taxes.shown.map(item => item.official),
    ["Imposta sul valore aggiunto", "Imposta sul reddito delle persone fisiche"]
  );
  const smallest = Math.min(...taxes.shown.map(item => item.collected));
  const shown = new Set(taxes.shown.map(item => item.code));
  assert.ok(
    taxes.rows.filter(item => !shown.has(item.code)).every(item => item.collected <= smallest),
    "nessuna imposta fuori dal disegno ha riscosso di più"
  );
  for (const item of taxes.shown) assert.ok(Math.abs(item.share - (item.collected / item.definitive) * 100) < 1e-9, item.official);
  const texts = must(executionTexts(it, "it-IT", data), "frasi");
  assert.equal(texts["exec-tax-key"], "2025, le 2 imposte che rendono di più.");
  assert.equal(texts["exec-tax-1-value"], "92,0 su 100 previsti");
  assert.equal(texts["exec-tax-2-name"], "IRPEF, l’imposta sul reddito delle persone");
  assert.equal(texts["exec-tax-2-value"], "95,8 su 100 previsti");
  assert.match(must(texts["exec-tax-total"], "totale"), /20,5\u00a0miliardi sotto la previsione definitiva/);
  assert.equal(
    texts["exec-tax-reconcile"],
    "Le 13 tipologie sommano 515 articoli del Titolo I e tornano ai suoi totali: 651.975.240.057\u00a0euro previsti in via definitiva e 631.498.831.309,37\u00a0euro riscossi."
  );
  // Due barre di 100 sulla stessa scala: 92,0 e 95,8 piene, 8,0 e 4,2 tratteggiate. Il tratteggio dell'IVA è
  // lungo quasi il doppio di quello dell'IRPEF: è la differenza che due riquadri di quadratini nascondevano.
  const widths = must(executionWidths(data), "larghezze");
  assert.deepEqual([widths["exec-tax-1-fill"], widths["exec-tax-1-rest"]], ["92%", "8%"]);
  assert.deepEqual([widths["exec-tax-2-fill"], widths["exec-tax-2-rest"]], ["95.8%", "4.2%"]);
  assert.equal(texts["exec-tax-1-rest"], "8,0\u00a0€ in meno del previsto");
  assert.equal(texts["exec-tax-2-rest"], "4,2\u00a0€ in meno del previsto");
  const classes = must(executionClasses(data), "classi");
  assert.equal(classes["exec-tax-1"], "scale-bar is-answer");
  assert.equal(classes["exec-tax-2"], "scale-bar is-answer");
  const tables = must(executionTables(it, "it-IT", data), "tabelle");
  assert.equal(tables.taxTypes.rows.length, 13);
  assert.equal(tables.categories.rows.length, 20);
  assert.equal(tables.titles.rows.length, 3);
});

void test("un’imposta senza previsione positiva non entra nel disegno e non diventa uno zero", async () => {
  const data = await snapshot();
  const changed: ExecutionSnapshot = {
    ...data,
    revenueCollection: data.revenueCollection.map(row => ({
      ...row,
      taxTypes: row.taxTypes.map(item => (item.label === "Imposta sul valore aggiunto" ? { ...item, definitive: 0 } : item))
    }))
  };
  const taxes = must(taxTypeFigures(changed), "tipologie");
  assert.deepEqual(
    taxes.shown.map(item => item.official),
    ["Imposta sul reddito delle persone fisiche", "Imposta sul reddito delle societa'"]
  );
  assert.equal(
    must(
      taxes.rows.find(item => item.official === "Imposta sul valore aggiunto"),
      "IVA"
    ).share,
    null
  );
});

void test("le frasi in inglese e nell'HTML sono quelle del modello", async () => {
  const data = await snapshot();
  const english = must(executionTexts(en, "en-GB", data), "frasi inglesi");
  assert.equal(english["exec-lead"], "In 2025, out of every 100 euros the State was authorised to spend, it paid 89.6 within the year.");
  assert.equal(english["exec-tax-1-value"], "92.0 of 100 forecast");
  for (const [page, lang] of [
    ["../public/previsto-e-speso.html", "it"],
    ["../public/en/previsto-e-speso.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(withLeads(html, lang), html, `${page}: npm run build:leads`);
  }
});

void test("una previsione di entrata non positiva: la risposta dice che il rapporto non è calcolabile, senza abbreviazioni e con la barra vuota", async () => {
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
    const widths = must(executionWidths(changed), "larghezze con previsione nulla");
    assert.equal(
      must(
        figures.titles.find(item => item.code === "1"),
        "imposte"
      ).share,
      null
    );
    const bar = [widths["exec-rev-fill"], widths["exec-rev-rest"]];
    if (allTitles) {
      assert.equal(figures.share, null);
      assert.equal(texts["exec-rev-value"], "non calcolabile");
      assert.deepEqual(bar, ["0%", "0%"], "né pieno né tratteggio senza un rapporto: un tratteggio intero direbbe che manca tutto");
      assert.equal(texts["exec-rev-rest"], "");
    } else {
      // Il riscosso supera il previsto rimasto: la barra di 100 non basta, e la riga lo dice.
      assert.deepEqual(bar, ["100%", "0%"]);
      assert.match(must(texts["exec-rev-collected"], "riscosso"), /: più del previsto$/);
      assert.equal(texts["exec-rev-rest"], "");
    }
    for (const [name, text] of Object.entries(texts)) {
      if (name.startsWith("exec-rev")) assert.doesNotMatch(text, /n\.d\.|n\/a|NaN|Infinity/, name);
    }
    assert.match(
      executionTables(it, "it-IT", changed)
        ?.titles.rows.map(row => row.join(" "))
        .join(" ") ?? "",
      /n\.d\./,
      "la tabella mantiene l'indicazione del dato non calcolabile"
    );
  }
});

void test("l'esempio del vocabolario: su 100 euro accertati, quanti riscossi; stessi titoli e stesso anno della quarta domanda", async () => {
  const data = await snapshot();
  const revenue = must(revenueFigures(data), "entrate");
  const figures = must(assessedFigures(data), "accertato");
  assert.equal(figures.year, revenue.year);
  assert.equal(figures.assessed, revenue.assessed);
  assert.equal(figures.collected, revenue.collected);
  assert.ok(figures.paidToTreasury <= figures.collected, "il versato è una parte del riscosso");
  assert.ok(Math.abs(figures.share - (revenue.collected / revenue.assessed) * 100) < 1e-9);
  const texts = must(assessedTexts(it, "it-IT", data), "frasi");
  assert.equal(texts["voc-collected-label"], "2025: riscossi, ogni 100 euro accertati");
  assert.equal(texts["voc-collected-value"], "93,0\u00a0€");
  // I miliardi stanno nei dettagli: accanto a una scala di 100 euro i lettori li confondevano.
  assert.match(must(texts["voc-collected-detail"], "dettaglio"), /783,2\smld\s€ accertati, 728,4\smld\s€ riscossi/);
  assert.match(must(texts["voc-collected-detail"], "dettaglio"), /titoli I, II e III, senza i nuovi prestiti/);
  assert.match(must(texts["voc-collected-detail"], "dettaglio"), /calcolo del portale/);
  const english = must(assessedTexts(en, "en-GB", data), "English");
  assert.equal(english["voc-collected-label"], "2025: collected, per 100 euros assessed");
  assert.match(must(english["voc-collected-detail"], "detail"), /a portal calculation/);
  // La barra di 100: 93,0 piena e 7,0 tratteggiata.
  const widths = must(assessedWidths(data), "larghezze");
  assert.deepEqual([widths["voc-collected-fill"], widths["voc-collected-rest"]], ["93%", "7%"]);
  assert.equal(texts["voc-collected-rest"], "7,0\u00a0€ non riscossi");
  assert.equal(english["voc-collected-rest"], "€7.0 not collected");
  // La scheda riprende la cifra della barra: la domanda e il segno fra accertato e riscosso.
  assert.equal(texts["voc-missing-question"], "E i 7,0\u00a0€ non riscossi?");
  assert.equal(texts["voc-missing-mark"], "I 7,0\u00a0€ si fermano qui");
  assert.equal(english["voc-missing-question"], "And the €7.0 not collected?");
  assert.equal(english["voc-missing-mark"], "The €7.0 is still here");
});

void test("l'esempio del vocabolario senza un accertato positivo non scrive nulla; con un riscosso più alto la barra resta di 100", async () => {
  const data = await snapshot();
  const year = must(data.budgetExecution.at(-1), "ultimo anno").year;
  const withCategories = (change: (item: ExecutionSnapshot["revenueCollection"][number]["categories"][number]) => typeof item): ExecutionSnapshot => ({
    ...data,
    revenueCollection: data.revenueCollection.map(row => (row.year === year ? { ...row, categories: row.categories.map(change) } : row))
  });
  const none = withCategories(item => ({ ...item, assessed: 0 }));
  assert.equal(assessedFigures(none), null);
  assert.equal(assessedTexts(it, "it-IT", none), null);
  assert.equal(assessedWidths(none), null);
  const over = withCategories(item => ({ ...item, assessed: item.collected / 2 }));
  const widths = must(assessedWidths(over), "larghezze oltre 100");
  assert.deepEqual([widths["voc-collected-fill"], widths["voc-collected-rest"]], ["100%", "0%"]);
  const overTexts = must(assessedTexts(it, "it-IT", over), "frasi oltre 100");
  assert.equal(overTexts["voc-collected-rest"], "");
  assert.equal(overTexts["voc-missing-question"], "E quello che non è ancora riscosso?");
  assert.equal(overTexts["voc-missing-mark"], "");
});
