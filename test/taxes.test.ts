// /le-mie-tasse sul modello A2: l'IRPEF osservata nelle dichiarazioni (irpef.json, MEF Dipartimento delle
// Finanze). I test della sincronizzazione (scripts/sync-irpef.ts: unità in migliaia, riga TOTALE, limiti
// delle classi, host ufficiale), del modello (src/site/taxes-model.ts: rapporti fra totali con i loro
// denominatori, quote, media di classe, ricerca a ogni confine della consegna) e della pagina statica.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SnapshotShapeError, ScriptError, OfficialHostError } from "../scripts/errors.ts";
import { officialFinanceUrl } from "../scripts/sync-income.ts";
import { buildIrpefSnapshot, classBounds, parseIrpefCsv, SOURCES, UNIT_LINE, validateIrpefSnapshot } from "../scripts/sync-irpef.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { parseIncomeInput } from "../src/site/income-classes.ts";
import { translator } from "../src/site/leads.ts";
import { GRID_COLUMNS, apportion, gridRuns } from "../src/site/people-rows.ts";
import { numberFormat } from "../src/site/text.ts";
import {
  classMeanTax,
  pairGroups,
  per100,
  placeTaxIncome,
  taxFigures,
  taxesClasses,
  taxesTables,
  taxesTexts,
  taxesWidths,
  taxPlacementText
} from "../src/site/taxes-model.ts";
import { isIrpefSnapshot, type IrpefSnapshot } from "../src/site/types.ts";

const it = translator({});
// Le frasi si confrontano con gli spazi normali: quelli indivisibili fra cifra e unità li controlla test/numbers.test.ts.
const plain = (text: string | undefined): string => (text ?? "").replace(/\u00a0/g, " ");
const en = translator(EN);

// Il CSV ufficiale scaricato il 29 ottobre 2026 (dichiarazioni 2025), conservato con la consegna: lo
// stesso testo che legge la sincronizzazione.
const FIXTURE = "test/fixtures/mef-irpef-classes-2025.csv";

async function fixture(): Promise<string> {
  return readFile(new URL(`../${FIXTURE}`, import.meta.url), "utf8");
}

async function readIrpef(): Promise<IrpefSnapshot> {
  const path = "public/data/irpef.json";
  const parsed: unknown = JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), "utf8"));
  validateIrpefSnapshot(parsed);
  if (!isIrpefSnapshot(parsed)) throw new SnapshotShapeError(path, "irpef.json non nella forma attesa");
  return parsed;
}

function clone(data: IrpefSnapshot): IrpefSnapshot {
  const copy: unknown = JSON.parse(JSON.stringify(data));
  if (!isIrpefSnapshot(copy)) throw new SnapshotShapeError("copia", "copia non valida");
  return copy;
}

// ---------------------------------------------------------------------------------------------------
// La sincronizzazione
// ---------------------------------------------------------------------------------------------------

void test("il CSV: le colonne per nome, gli anni, la data, la riga TOTALE e l'unità in migliaia", async () => {
  const csv = parseIrpefCsv(await fixture());
  assert.equal(csv.declarationYear, 2025);
  assert.equal(csv.taxYear, 2024);
  assert.equal(csv.updatedAt, "2026-04-23");
  assert.equal(csv.rows.length, 35, "34 classi e la riga TOTALE");
  const total = must(
    csv.rows.find(row => row.label === "TOTALE"),
    "riga TOTALE"
  );
  assert.deepEqual(
    { taxpayers: total.taxpayers, incomeNetOfFlatTax: total.incomeNetOfFlatTax, netTax: total.netTax },
    { taxpayers: 42_837_963, incomeNetOfFlatTax: 1_052_889_309, netTax: 197_394_111 }
  );
  // Le classi delle perdite hanno ammontari negativi.
  assert.equal(must(csv.rows[0], "prima classe").income, -19_471);
  const snapshot = buildIrpefSnapshot(csv, "2026-10-29T00:00:00.000Z");
  validateIrpefSnapshot(snapshot);
  assert.equal(snapshot.classes.length, 34);
  assert.equal(snapshot.amountUnit, "migliaia di euro");
});

void test("il CSV si ferma su unità mancante, colonna sparita, cella nascosta letta dalla pagina e TOTALE assente", async () => {
  const text = await fixture();
  assert.throws(() => parseIrpefCsv(text.replace(UNIT_LINE, "Ammontare in euro")), ScriptError);
  assert.throws(() => parseIrpefCsv(text.replace("Imposta netta - Ammontare", "Imposta netta - Importo")), ScriptError);
  // «***» in una colonna che la pagina legge non diventa uno zero.
  const hidden = text.replace(/^(da 0 a 1\.000;0-1000;)2\.211\.066;/m, "$1***;");
  assert.notEqual(hidden, text);
  assert.throws(() => parseIrpefCsv(hidden), SnapshotShapeError);
  const csv = parseIrpefCsv(text);
  assert.throws(() => buildIrpefSnapshot({ ...csv, rows: csv.rows.filter(row => row.label !== "TOTALE") }, "x"), SnapshotShapeError);
});

void test("i limiti delle classi dai nomi ufficiali", () => {
  assert.deepEqual(classBounds("minore di -1.000"), { lower: null, upper: -1000 });
  assert.deepEqual(classBounds("da -1.000 a 0"), { lower: -1000, upper: 0 });
  assert.deepEqual(classBounds("zero"), { lower: 0, upper: 0 });
  assert.deepEqual(classBounds("da 29.000 a 35.000"), { lower: 29_000, upper: 35_000 });
  assert.deepEqual(classBounds("oltre 300.000"), { lower: 300_000, upper: null });
  assert.throws(() => classBounds("fino a 10"), ScriptError);
});

void test("lo snapshot: il TOTALE è ufficiale, la somma delle classi non si forza, gli ammontari sono in migliaia", async () => {
  const data = await readIrpef();
  const figures = must(taxFigures(data), "cifre");
  // I contribuenti tornano esatti; l'imposta netta delle classi arrotondate differisce di 3 migliaia.
  assert.equal(
    data.classes.reduce((sum, item) => sum + item.taxpayers, 0),
    data.total.taxpayers
  );
  assert.equal(data.total.netTax - figures.classTaxSum, 3);
  // Un ammontare in euro invece che in migliaia esce dai limiti della classe.
  const euros = clone(data);
  const broken = {
    ...euros,
    classes: euros.classes.map(item => (item.label === "da 29.000 a 35.000" ? { ...item, income: item.income * 1000 } : item))
  };
  assert.throws(() => {
    validateIrpefSnapshot(broken);
  }, SnapshotShapeError);
  // Classi fuori ordine, una fonte non ufficiale o un totale ritoccato si fermano.
  assert.throws(() => {
    validateIrpefSnapshot({ ...data, classes: [...data.classes].reverse() });
  }, SnapshotShapeError);
  assert.throws(() => {
    validateIrpefSnapshot({ ...data, sources: { ...data.sources, classes: "https://example.com/irpef.csv" } });
  }, SnapshotShapeError);
  assert.throws(() => {
    validateIrpefSnapshot({ ...data, total: { ...data.total, taxpayers: data.total.taxpayers + 1 } });
  }, SnapshotShapeError);
  assert.throws(() => {
    validateIrpefSnapshot({ ...data, total: { ...data.total, netTax: data.total.netTax + 1000 } });
  }, SnapshotShapeError);
});

void test("ogni fonte passa dal controllo di finanze.gov.it in HTTPS", async () => {
  const data = await readIrpef();
  assert.deepEqual(data.sources, SOURCES);
  for (const url of Object.values(SOURCES)) assert.equal(new URL(url).hostname, "www1.finanze.gov.it");
  assert.throws(() => {
    validateIrpefSnapshot({ ...data, sources: { ...data.sources, extra: "https://www1.finanze.gov.it/x" } });
  }, SnapshotShapeError);
  assert.throws(() => {
    validateIrpefSnapshot({ ...data, sources: { ...data.sources, table: "http://www1.finanze.gov.it/x" } });
  }, SnapshotShapeError);
  assert.throws(() => officialFinanceUrl("http://www1.finanze.gov.it/x"), OfficialHostError);
  assert.throws(() => officialFinanceUrl("https://finanze.gov.it.example.com/x"), OfficialHostError);
});

// ---------------------------------------------------------------------------------------------------
// Il modello
// ---------------------------------------------------------------------------------------------------

void test("il rapporto nazionale usa la riga TOTALE e il reddito al netto della cedolare secca", async () => {
  const data = await readIrpef();
  const figures = must(taxFigures(data), "cifre");
  assert.equal(figures.ratio, (197_394_111 / 1_052_889_309) * 100);
  assert.notEqual(figures.ratio, (data.total.netTax / data.total.income) * 100, "non il reddito con la cedolare secca");
  const texts = must(taxesTexts(it, "it-IT", data), "testi");
  assert.equal(plain(texts["tax-lead"]), "Nel 2024, su 100 euro di reddito dichiarato, 18,7 sono di imposta sul reddito (IRPEF).");
  // I due totali stanno nei dettagli, con i loro nomi ufficiali.
  assert.equal(
    plain(texts["tax-totals-note"]),
    "Nelle dichiarazioni presentate nel 2025 l’IRPEF netta è 197,4 miliardi di euro, su 1.052,9 miliardi di reddito complessivo al netto della cedolare secca."
  );
  // 100 quadratini, 19 pieni: 18,7 arrotondato all'unità, per colonne da sinistra.
  const widths = must(taxesWidths(data), "larghezze");
  assert.deepEqual(
    [1, 2, 3, 4].map(row => widths[`tax-all-row-${String(row)}`]),
    ["20%", "20%", "20%", "16%"]
  );
  assert.match(plain(texts["tax-totals-rounding"]), /197\.394\.108 migliaia di euro, 3 migliaia in meno del totale ufficiale/);
  assert.equal(per100(10, 0), null, "nessun rapporto su una base non positiva");
  assert.equal(per100(10, -5), null);
});

void test("le cinque fasce: rapporti di totali, quote sui totali ufficiali, nessuna classe divisa", async () => {
  const data = await readIrpef();
  const figures = must(taxFigures(data), "cifre");
  assert.deepEqual(
    figures.bands.map(band => band.classes.length),
    [17, 3, 2, 7, 5]
  );
  assert.deepEqual(
    figures.bands.map(band => Math.round((band.ratio ?? NaN) * 100) / 100),
    [6.69, 14.58, 21.2, 26.94, 34.18]
  );
  assert.deepEqual(
    figures.bands.map(band => Math.round(band.taxpayerShare * 100) / 100),
    [47.13, 34.09, 11.12, 5.9, 1.75]
  );
  assert.deepEqual(
    figures.bands.map(band => Math.round(band.taxShare * 100) / 100),
    [6.16, 28.72, 20.31, 22.22, 22.6]
  );
  // Le quote dei contribuenti sommano 100; quelle dell'IRPEF quasi, perché il denominatore è il totale ufficiale.
  assert.ok(Math.abs(figures.bands.reduce((sum, band) => sum + band.taxpayerShare, 0) - 100) < 1e-9);
  assert.ok(Math.abs(figures.bands.reduce((sum, band) => sum + band.taxShare, 0) - 100) < 0.001);
  const texts = must(taxesTexts(it, "it-IT", data), "testi");
  assert.equal(plain(texts["tax-bands-label"]), "IRPEF ogni 100 euro di reddito nel 2024, dai redditi più bassi ai più alti");
  assert.equal(plain(texts["tax-bands-value"]), "da 6,7 € a 30,2 €");
  // I disegni hanno quattro gruppi, gli stessi della terza domanda; le cinque fasce restano nella tabella.
  const groups = pairGroups(figures);
  assert.equal(texts["tax-band-5-value"], undefined);
  assert.deepEqual(
    [1, 2, 3, 4].map(n => plain(texts[`tax-band-${String(n)}-name`])),
    ["Fino a 20.000 €", "20.000–35.000 €", "35.000–50.000 €", "Oltre 50.000 €"]
  );
  assert.deepEqual(
    [1, 2, 3, 4].map(n => texts[`tax-band-${String(n)}-name`]),
    [1, 2, 3, 4].map(n => texts[`tax-pair-${String(n)}-name`]),
    "gli stessi nomi nelle due domande"
  );
  assert.deepEqual(
    [1, 2, 3, 4].map(n => plain(texts[`tax-band-${String(n)}-value`])),
    ["6,7 €", "14,6 €", "21,2 €", "30,2 €"]
  );
  assert.equal(texts["tax-bands-missing"], "", "tutte le fasce hanno un rapporto");
  const classes = must(taxesClasses(data), "classi");
  assert.deepEqual(
    [1, 2, 3, 4].map(n => classes[`tax-band-${String(n)}-block`]),
    ["scale-bar tone-1", "scale-bar tone-2", "scale-bar tone-3", "scale-bar is-answer tone-primary"],
    "ogni gruppo ha il colore che ha nella terza domanda, il più alto in primario"
  );
  // Una barra per fascia sulla stessa scala da zero: il limite è la cifra tonda che contiene il rapporto
  // più alto (40), scritto in fondo alla scala con la sua metà, e ogni barra è il rapporto su quel limite.
  assert.deepEqual([texts["tax-bands-scale-mid"], texts["tax-bands-scale-high"]], ["20", "40\u00a0€"]);
  const widths = must(taxesWidths(data), "larghezze");
  assert.deepEqual(
    [1, 2, 3, 4].map(n => widths[`tax-band-${String(n)}-fill`]),
    groups.map(band => `${String(Math.round(((band.ratio ?? NaN) / 40) * 1000) / 10)}%`)
  );
  assert.deepEqual(
    [1, 2, 3, 4].map(n => widths[`tax-band-${String(n)}-fill`]),
    ["16.7%", "36.5%", "53%", "75.4%"]
  );
});

void test("una fascia senza reddito positivo non si disegna e non diventa uno zero", async () => {
  const data = await readIrpef();
  const first = must(taxFigures(data), "cifre").bands[0];
  const members = new Set(must(first, "prima fascia").classes);
  const changed = { ...data, classes: data.classes.map((item, index) => (members.has(index) ? { ...item, incomeNetOfFlatTax: 0 } : item)) };
  assert.equal(must(taxFigures(changed), "cifre").bands[0]?.ratio, null);
  const texts = must(taxesTexts(it, "it-IT", changed), "testi");
  assert.equal(texts["tax-band-1-value"], "");
  assert.match(must(texts["tax-bands-missing"], "nota"), /non compaiono nel disegno/);
  assert.equal(must(taxesClasses(changed), "classi")["tax-band-1-block"], "scale-bar is-missing-row");
  assert.equal(must(taxesWidths(changed), "larghezze")["tax-band-1-fill"], "0%", "nessuna barra per la fascia senza rapporto");
  assert.doesNotMatch(Object.values(texts).join(" "), /n\.d\.|NaN|Infinity/);
});

void test("da chi viene l'IRPEF: su 100 persone e su 100 euro di IRPEF, la parte di chi ha dichiarato oltre 50.000 euro", async () => {
  const data = await readIrpef();
  const figures = must(taxFigures(data), "cifre");
  // Il gruppo somma conteggi e importi delle due fasce più alte, non le quote arrotondate.
  const { top } = figures;
  assert.deepEqual([top.lower, top.upper], [50_000, null]);
  const bands = figures.bands;
  const share = (indexes: readonly number[], key: "taxpayers" | "netTax"): number =>
    (indexes.reduce((sum, index) => sum + must(bands[index], "fascia")[key], 0) / figures.total[key]) * 100;
  assert.equal(top.taxpayerShare, share([3, 4], "taxpayers"));
  assert.equal(top.taxShare, share([3, 4], "netTax"));
  const texts = must(taxesTexts(it, "it-IT", data), "testi");
  assert.equal(plain(texts["tax-shares-label"]), "Su 100 euro di IRPEF nel 2024, vengono da chi ha dichiarato oltre 50.000 euro");
  assert.equal(texts["tax-shares-value"], "44,8\u00a0€");
  // La stessa persona di gruppo in due griglie allineate: 100 contribuenti e 100 euro di IRPEF.
  assert.equal(plain(texts["tax-shares-note"]), "Sono 7,7 contribuenti su 100.");
  // Tutte e due le parentesi portano il nome del gruppo, lo stesso della chiave.
  assert.equal(plain(texts["tax-top-people-value"]), "Oltre 50.000 €");
  assert.equal(plain(texts["tax-top-tax-value"]), "Oltre 50.000 €");
  assert.equal(texts["tax-top-people-value"], texts["tax-pair-4-name"], "lo stesso nome della chiave");
  // Quattro gruppi, gli stessi nelle due griglie e nella chiave: le tre fasce basse e il gruppo più alto,
  // ognuno con le sue due quote sui totali ufficiali; le quote di ogni griglia fanno 100.
  const groups = pairGroups(figures);
  assert.equal(groups.length, 4);
  assert.deepEqual(groups.at(-1), top);
  for (const key of ["taxpayerShare", "taxShare"] as const)
    assert.ok(Math.abs(groups.reduce((sum, group) => sum + group[key], 0) - 100) < 0.01, `${key}: le quattro parti fanno 100`);
  groups.forEach((group, index) => {
    assert.equal(texts[`tax-pair-${String(index + 1)}-people`], group.taxpayerShare.toFixed(1).replace(".", ","));
    assert.equal(texts[`tax-pair-${String(index + 1)}-tax`], group.taxShare.toFixed(1).replace(".", ","));
  });
  // Due griglie di 100 segni, con i resti più grandi; il gruppo più alto a destra in tutte e due, e la
  // parentesi parte dove finiscono gli altri.
  const widths = must(taxesWidths(data), "larghezze");
  for (const [prefix, key] of [
    ["tax-people", "taxpayerShare"],
    ["tax-euro", "taxShare"]
  ] as const) {
    const counts = must(apportion(groups.map(group => group[key])), prefix);
    assert.equal(
      counts.reduce((sum, count) => sum + count, 0),
      100
    );
    must(gridRuns(counts), "righe").forEach((row, line) => {
      row.forEach((cells, group) => {
        assert.equal(widths[`${prefix}-${String(line + 1)}-${String(group + 1)}`], `${String((cells * 100) / GRID_COLUMNS)}%`);
      });
    });
    assert.equal(widths[`${prefix}-top-start`], `${String(100 - (counts.at(-1) ?? 0))}%`);
  }
  assert.equal(figures.total.netTax - figures.classTaxSum, 3, "scarto ufficiale di 3.000 euro");
  assert.match(must(texts["tax-shares-rounding"], "nota"), /3.000/);
});

void test("la media di classe divide l'imposta netta per tutti i contribuenti della classe", async () => {
  const data = await readIrpef();
  const item = must(
    data.classes.find(entry => entry.label === "da 29.000 a 35.000"),
    "classe"
  );
  assert.equal(classMeanTax(item), (item.netTax * 1000) / item.taxpayers);
  assert.ok(item.netTaxCount < item.taxpayers, "non tutti hanno un'imposta netta: la media li conta tutti");
  assert.equal(Math.round(must(classMeanTax(item), "media") * 100) / 100, 5340.79);
  // Uno zero è un dato: la classe c'è e non ha imposta.
  assert.equal(classMeanTax(must(data.classes[2], "zero")), 0);
});

// I confini della consegna («Ricerca classe»): limiti inclusivi ed esclusivi come nella fonte.
void test("la ricerca: ogni confine cade nella classe giusta, con media e contribuenti, mai un'imposta personale", async () => {
  const data = await readIrpef();
  const cases: readonly (readonly [string, string, number])[] = [
    ["−2.000", "minore di -1.000", 0],
    ["-1.000", "da -1.000 a 0", 0],
    ["0", "zero", 0],
    ["1.000", "da 0 a 1.000", 15],
    ["20.000", "da 15.000 a 20.000", 1479],
    ["20.001", "da 20.000 a 26.000", 2823],
    ["29.000", "da 26.000 a 29.000", 3847],
    ["30.000", "da 29.000 a 35.000", 5341],
    ["35.000", "da 29.000 a 35.000", 5341],
    ["35.001", "da 35.000 a 40.000", 7330],
    ["100.000", "da 90.000 a 100.000", 27_165],
    ["1.000.000", "oltre 300.000", 221_765]
  ];
  for (const [text, label, mean] of cases) {
    const parsed = parseIncomeInput(text, "it-IT");
    if (parsed.kind !== "value") assert.fail(`${text}: non è un importo`);
    const place = placeTaxIncome(data, parsed.value);
    assert.equal(place.item.label, label, text);
    assert.equal(Math.round(must(place.mean, "media")), mean, text);
    const result = taxPlacementText(it, "it-IT", data, parsed.value);
    // Sopra la cifra il gruppo di cui è la media, poi la cifra: mai la propria imposta.
    assert.match(result.label, /^Media di chi ha dichiarato /, result.label);
    assert.equal(result.title, `${numberFormat("it-IT", { maximumFractionDigits: 0 }).format(Math.round(must(place.mean, "media")))}\u00a0€ di IRPEF`, text);
    const body = result.lines.join(" ");
    assert.ok(body.includes(`sono ${numberFormat("it-IT", { maximumFractionDigits: 0 }).format(place.item.taxpayers)} persone`), body);
    assert.match(body, /non è il calcolo della tua imposta/);
    assert.equal(result.lines.length, 2, "quante persone, e che cosa è la media");
    // La classe fra 100 contribuenti: parti fatte di classi intere, che sommano 100, dentro la sua fascia.
    const position = must(result.position, `${text}: posizione`);
    assert.ok(Math.abs(position.below.drawn + position.inside.drawn + position.above.drawn - 100) < 1e-6, text);
    assert.ok(Math.abs(position.inside.drawn - (place.item.taxpayers / data.total.taxpayers) * 100) < 1e-9, text);
    assert.ok(
      position.bandStart <= position.below.drawn + 1e-9 && position.bandStart + position.bandWidth >= position.below.drawn + position.inside.drawn - 1e-9,
      text
    );
    assert.ok(result.band.startsWith("Fascia più ampia: "), result.band);
    assert.equal(result.official, `Classe ufficiale «${place.item.label}»`, text);
    assert.doesNotMatch(`${result.title} ${body}`, /paghi|dovrai|la tua IRPEF è/, `${text}: nessuna imposta personale`);
  }
  assert.deepEqual(parseIncomeInput("", "it-IT"), { kind: "empty" });
  assert.equal(parseIncomeInput("abc", "it-IT").kind, "invalid");
  // In inglese le cifre si leggono con i separatori inglesi e il risultato è tradotto.
  const english = taxPlacementText(en, "en-GB", data, 30_000);
  assert.equal(plain(`${english.label}: ${english.title}`), "Average for people who reported between 29,000 and 35,000 euros: €5,341 of IRPEF");
  // L'etichetta dice la classe con i suoi due limiti, anche ai bordi.
  const label = (value: number): string => plain(taxPlacementText(it, "it-IT", data, value).label);
  assert.equal(label(30_000), "Media di chi ha dichiarato tra 29.000 e 35.000 euro");
  assert.equal(label(0), "Media di chi ha dichiarato zero euro");
  assert.equal(label(1_000_000), "Media di chi ha dichiarato oltre 300.000 euro");
  assert.equal(label(-2000), "Media di chi ha dichiarato meno di −1.000 euro");
  // Una classe senza contribuenti non ha una media, e non diventa zero.
  const item = must(
    data.classes.find(entry => entry.label === "da 29.000 a 35.000"),
    "classe"
  );
  const empty = { ...data, classes: data.classes.map(entry => (entry === item ? { ...entry, taxpayers: 0, netTaxCount: 0 } : entry)) };
  assert.equal(plain(taxPlacementText(it, "it-IT", empty, 30_000).title), "L’IRPEF media non si può calcolare");
});

void test("le tabelle dei dettagli tengono la riga TOTALE ufficiale e i nomi MEF delle 34 classi", async () => {
  const data = await readIrpef();
  const tables = must(taxesTables(it, "it-IT", data), "tabelle");
  assert.deepEqual(
    tables.classes.rows.map(row => row[0]),
    data.classes.map(item => item.label)
  );
  assert.deepEqual(must(tables.bands.rows.at(-1), "totale")[0], "Totale MEF");
  assert.equal(must(tables.bands.rows.at(-1), "totale")[4], "18,7\u00a0€");
  assert.equal(must(tables.totals.rows[3], "imposta netta")[2], "197.394.111");
  // In inglese ogni scritta della pagina ha la sua traduzione.
  const english = must(taxesTexts(en, "en-GB", data), "testi inglesi");
  assert.equal(plain(english["tax-lead"]), "In 2024, out of 100 euros of reported income, 18.7 are income tax (IRPEF).");
  // I nomi ufficiali delle classi di ogni fascia stanno nella tabella.
  assert.equal(must(tables.bands.rows[0], "prima fascia")[1], "da «minore di -1.000» a «da 15.000 a 20.000» (17 classi)");
});

// ---------------------------------------------------------------------------------------------------
// La pagina
// ---------------------------------------------------------------------------------------------------

void test("il titolo di /le-mie-tasse è la domanda del menu, e la pagina segue le quattro domande della consegna", async () => {
  const question = "Quanto pesa l’IRPEF sui redditi dichiarati?";
  const nav = await readFile(new URL("../src/site/app/nav.ts", import.meta.url), "utf8");
  assert.ok(nav.includes(`question: t\`${question}\``), "la domanda è quella di NAV_LINKS");
  for (const [page, title] of [
    ["../public/le-mie-tasse.html", question],
    ["../public/en/le-mie-tasse.html", EN[question]]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.equal(/<h1[^>]*>([^<]*)<\/h1>/.exec(html)?.[1], title, `${page}: il titolo è la domanda del menu`);
    const order = ['id="tasse-intro-answer"', 'id="classe"', 'id="rapporto"', 'id="quote"', 'id="fascia"', 'id="tax-search"'].map(id => html.indexOf(id));
    assert.ok(!order.includes(-1), `${page}: apertura, quattro domande e ricerca`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: in ordine`
    );
    assert.equal((html.match(/class="thread-question"/g) ?? []).length, 4);
    assert.match(html, /<label for="tax-search-amount" class="field-box"><span>[^<]+<\/span><div class="field-number"><input id="tax-search-amount"/);
    assert.doesNotMatch(html, /tax-receipt|tax-contrib|analysis-card-dark/, `${page}: niente scontrino né scheda scura`);
    assert.match(html, /data-source="finanze"/);
  }
});
