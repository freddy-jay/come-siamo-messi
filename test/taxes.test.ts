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
import { numberFormat } from "../src/site/text.ts";
import {
  EXAMPLE_INCOME,
  classMeanTax,
  per100,
  placeTaxIncome,
  taxFigures,
  taxesClasses,
  taxesTables,
  taxesTexts,
  taxesWidths,
  taxClassTexts,
  taxPlacementText
} from "../src/site/taxes-model.ts";
import { isIrpefSnapshot, type IrpefSnapshot } from "../src/site/types.ts";

const it = translator({});
// Le frasi si confrontano con gli spazi normali: quelli indivisibili fra cifra e unità li controlla test/numbers.test.ts.
const plain = (text: string | undefined): string => (text ?? "").replace(/\u00a0/g, " ");
const en = translator(EN);

// Il CSV ufficiale scaricato il 29 ottobre 2026 (dichiarazioni 2025), conservato con la consegna: lo
// stesso testo che legge la sincronizzazione.
const FIXTURE = "mockups/arena-a2/evidence/mef-irpef-classes-2025.csv";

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
  assert.equal(
    plain(texts["tax-lead"]),
    "Per il 2024 risultano circa 18,7 euro di IRPEF netta dichiarata ogni 100 euro di reddito complessivo, esclusi gli affitti tassati a parte. Sono 197,4 miliardi di imposta su 1.052,9 miliardi di reddito: un rapporto fra totali, non la percentuale dovuta da ciascuno."
  );
  assert.equal(texts["tax-ratio-value"], "18,7\u00a0€");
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
  assert.equal(texts["tax-bands-value"], "34,2\u00a0€");
  assert.equal(
    plain(texts["tax-bands-note"]),
    "Il rapporto fra i totali dichiarati varia da 6,7 euro di imposta netta ogni 100 euro di reddito complessivo al netto della cedolare secca nella fascia fino a 20.000 euro a 34,2 euro nella fascia oltre 100.000 euro. Nelle tre fasce intermedie è 14,6, 21,2 e 26,9 euro."
  );
  assert.equal(texts["tax-shares-value"], "28,7%");
  assert.equal(
    plain(texts["tax-shares-note"]),
    "Nella stessa fascia sta il 34,1% dei contribuenti. Nella fascia oltre 100.000 euro, l’1,8% dei contribuenti rappresenta il 22,6% dell’IRPEF netta dichiarata."
  );
  assert.equal(taxesClasses(data)?.["tax-band-5"], "bar-row-bar is-answer", "la fascia con il rapporto più alto è la risposta");
  const widths = must(taxesWidths(data), "larghezze");
  assert.equal(widths["tax-band-5"], "85.4%", "34,18 € su una scala da 0 a 40 €");
  assert.equal(widths["tax-share-1-people"], "47.1%", "47,13% su una scala da 0 a 100%");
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
  const texts = must(taxesTexts(it, "it-IT", data), "testi");
  assert.equal(texts["tax-class-value"], "5.341\u00a0€");
  assert.match(must(texts["tax-class-label"], "etichetta"), /^Esempio con 30\.000\u00a0€ di reddito:/);
  assert.match(must(texts["tax-class-note"], "nota"), /^30\.000\u00a0€ di reddito dichiarato: classe MEF «da 29\.000 a 35\.000»\./);
  assert.equal(placeTaxIncome(data, EXAMPLE_INCOME).item.label, "da 29.000 a 35.000");
});

void test("la risposta in grande usa la classe cercata e distingue una media assente dallo zero", async () => {
  const data = await readIrpef();
  for (const [income, label, mean] of [
    [0, "zero", "0\u00a0€"],
    [-2000, "minore di -1.000", "0\u00a0€"],
    [35001, "da 35.000 a 40.000", "7.330\u00a0€"]
  ] as const) {
    const answer = taxClassTexts(it, "it-IT", data, income, "search");
    assert.equal(answer["tax-class-label"], `IRPEF netta media nella classe MEF «${label}», anno d’imposta 2024`);
    assert.equal(answer["tax-class-value"], mean);
    assert.match(plain(answer["tax-class-note"]), /calcolo del portale/);
    assert.doesNotMatch(Object.values(answer).join(" "), /Esempio|30\.000|5\.341/);
  }
  const missing = {
    ...data,
    classes: data.classes.map(item => (item.label === "da 29.000 a 35.000" ? { ...item, taxpayers: 0 } : item))
  };
  const unavailable = taxClassTexts(it, "it-IT", missing, 30000, "search");
  assert.equal(unavailable["tax-class-value"], "Media non disponibile");
  assert.match(plain(unavailable["tax-class-note"]), /La media della classe non è disponibile\./);
  assert.doesNotMatch(plain(unavailable["tax-class-note"]), /divisa per tutti i 0/);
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
    assert.ok(result.title.endsWith(`classe MEF «${label}»`), result.title);
    const body = result.lines.join(" ");
    assert.ok(body.includes(`tutti i ${numberFormat("it-IT", { maximumFractionDigits: 0 }).format(place.item.taxpayers)} contribuenti`), body);
    assert.match(body, /non il calcolo della tua imposta/);
    assert.doesNotMatch(body, /paghi|dovrai|la tua IRPEF è/, `${text}: nessuna imposta personale`);
  }
  assert.deepEqual(parseIncomeInput("", "it-IT"), { kind: "empty" });
  assert.equal(parseIncomeInput("abc", "it-IT").kind, "invalid");
  // In inglese le cifre si leggono con i separatori inglesi e il risultato è tradotto.
  const english = taxPlacementText(en, "en-GB", data, 30_000);
  assert.match(english.title, /MEF class «da 29\.000 a 35\.000»/);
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
  assert.equal(
    plain(english["tax-lead"]),
    "For tax year 2024, declared net IRPEF is about €18.7 per €100 of total income, excluding rents taxed separately. That is €197.4 billion of tax on €1,052.9 billion of income: a ratio of totals, not each person’s tax rate."
  );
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

void test("IRPEF: due composizioni distinte sui totali ufficiali senza rinormalizzare", async () => {
  const data = await readIrpef();
  const figures = must(taxFigures(data), "cifre");
  const widths = must(taxesWidths(data), "larghezze");
  assert.equal(widths["tax-share-people-total"], "100%");
  assert.equal(widths["tax-share-tax-total"], "100%");
  for (const kind of ["people", "tax"] as const) {
    let remaining = 100;
    let previous = 100;
    for (const [index, band] of figures.bands.entries()) {
      remaining -= kind === "people" ? band.taxpayerShare : band.taxShare;
      const offset = Math.round(remaining * 10) / 10;
      const key = `tax-share-${String(index + 1)}-${kind}`;
      assert.equal(widths[`${key}-offset`], `${String(offset)}%`);
      assert.equal(widths[key], `${String(Math.round((previous - offset) * 10) / 10)}%`);
      previous = offset;
    }
  }
  assert.equal(figures.total.netTax - figures.classTaxSum, 3, "scarto ufficiale di 3.000 euro");
  assert.ok(figures.bands.reduce((total, band) => total + band.taxShare, 0) < 100, "le quote non sono rinormalizzate");
  assert.match(must(taxesTexts(it, "it-IT", data)?.["tax-shares-rounding"], "nota"), /3.000/);
});

void test("la ricerca spiega il rapporto assente della fascia senza n.d. e conserva la media della classe", async () => {
  const data = await readIrpef();
  for (const income of [0, -1]) {
    const changed = { ...data, classes: data.classes.map(item => ({ ...item, incomeNetOfFlatTax: income })) };
    const result = taxPlacementText(it, "it-IT", changed, 25000);
    const original = taxPlacementText(it, "it-IT", data, 25000);
    assert.equal(result.lines[1], original.lines[1], "la media della classe non dipende dal rapporto della fascia");
    assert.match(result.lines.join(" "), /Il rapporto della fascia non è calcolabile perché il reddito totale non è positivo/);
    assert.doesNotMatch(result.lines.join(" "), /n\.d\.|n\/a|NaN|Infinity/);
  }
});
