import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import {
  EU,
  ITALY,
  RATIO_SQUARES,
  TILE_ORDER,
  estimateAt,
  historyFigures,
  inequalityClasses,
  inequalityHeights,
  inequalityPanels,
  inequalityTables,
  inequalityTexts,
  inequalityWidths,
  povertyFigures,
  quintileMean,
  ratioFigures,
  sharesFigures
} from "../src/site/inequality-model.ts";
import { isInequalitySnapshot, type InequalityPoint, type InequalitySnapshot } from "../src/site/types.ts";
import { rankBars } from "../src/site/rank-bars.ts";
import { numberFormat } from "../src/site/text.ts";
import { unitRows } from "../src/site/unit-grid.ts";

// /disuguaglianza sul modello A2, nella direzione di «Il dato parla da sé»: ogni cifra, larghezza,
// altezza e classe della pagina esce da src/site/inequality-model.ts su inequality.json. Qui i conti si
// rifanno a mano sullo snapshot, e i casi della consegna (S80/S20 distinto dai percentili; cinque quote
// su 100; medie dei quinti dichiarate stime nominali, ora solo nella tabella; anno del reddito e
// dell'indagine distinguibili; soglia di povertà per tipo di famiglia) su snapshot veri e finti.
const italian = translator({});
const english = translator(EN);

async function snapshot(): Promise<InequalitySnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/inequality.json", import.meta.url), "utf8"));
  assert.ok(isInequalitySnapshot(parsed), "inequality.json nella forma del tipo");
  return parsed;
}

const valueAt = (points: readonly InequalityPoint[], year: number): number | undefined => points.find(point => point.year === year)?.value;
const two = (value: number): string => value.toFixed(2).replace(".", ",");
const one = (value: number): string => value.toFixed(1).replace(".", ",");

void test("la media stimata di un quinto è media nazionale × quota / 100 × 5, e ritrova le cifre della consegna", () => {
  // I valori di evidence/social: reddito medio 17.914 € (indagine 2014) e 25.011 € (2025), quote 6,8 e
  // 39,3 (2014), 7,5 e 38,7 (2025).
  assert.equal(quintileMean(17914, 6.8), 6091);
  assert.equal(quintileMean(25011, 7.5), 9379);
  assert.equal(quintileMean(17914, 39.3), 35201);
  assert.equal(quintileMean(25011, 38.7), 48396);
});

void test("domanda 1: l'ultima indagine di tutti i 27 paesi e dell'UE-27, detta in euro per ogni euro e con l'anno dei redditi", async () => {
  const data = await snapshot();
  const ratio = must(ratioFigures(data), "classifica");
  for (const country of data.ratio.countries) assert.ok(valueAt(country.points, ratio.year) !== undefined, country.geo);
  assert.equal(ratio.rows.length, 27);
  const italy = must(valueAt(data.ratio.italy, ratio.year), "Italia");
  const eu = must(valueAt(data.ratio.eu27, ratio.year), "UE-27");
  assert.equal(ratio.italy.value, italy);
  assert.equal(ratio.italy.rank, 1 + ratio.rows.filter(row => Math.round(row.value * 100) > Math.round(italy * 100)).length);
  assert.equal(ratio.eu.value, eu);
  const texts = must(inequalityTexts(italian, "it-IT", data), "testi");
  assert.equal(
    texts["ineq-lead"],
    `Nel ${String(ratio.year - 1)} in Italia, per ogni euro ricevuto dal 20% più povero delle persone, il 20% più ricco ne ha ricevuti ${two(italy)}. Nell’Unione europea (UE) ${two(eu)}.`
  );
  // La scheda non ripete la frase d'apertura sopra i quadrati: le cifre stanno accanto ai nomi.
  assert.equal(texts["ineq-ratio-label"], undefined);
  assert.equal(texts["ineq-ratio-value"], undefined);
  assert.equal(texts["ineq-ratio-it-value"], `${two(italy)}\u00a0€`);
  assert.equal(texts["ineq-ratio-eu-value"], `${two(eu)}\u00a0€`);
  // La posizione fra i 27 sta nei dettagli, detta calcolo del portale e senza giudizio.
  assert.match(must(texts["ineq-ratio-rank"], "posizione"), /posizione calcolata dal portale\. Prima vuol dire rapporto più alto, non peggiore\.$/);
  // S80/S20 non è un percentile: nessuna frase lo dice tale.
  for (const text of Object.values(texts)) assert.doesNotMatch(text, /percentile/);
});

void test("domanda 1: un quadrato è un euro, su una fila di sette; il rapporto che non ci entra non si taglia", async () => {
  const data = await snapshot();
  const ratio = must(ratioFigures(data), "classifica");
  const widths = must(inequalityWidths(data), "larghezze");
  const share = (value: number): string => `${String(Math.round((value / RATIO_SQUARES) * 1000) / 10)}%`;
  assert.equal(RATIO_SQUARES, 7);
  assert.equal(widths["ineq-ratio-base"], undefined, "il quadrato del gruppo più povero ha la sua colonna, sempre intero");
  assert.equal(widths["ineq-ratio-it"], share(ratio.italy.value));
  assert.equal(widths["ineq-ratio-eu"], share(ratio.eu.value));
  const high: InequalitySnapshot = {
    ...data,
    ratio: {
      ...data.ratio,
      italy: data.ratio.italy.map(point => (point.year === ratio.year ? { ...point, value: 8.4 } : point)),
      countries: data.ratio.countries.map(country =>
        country.geo === ITALY ? { ...country, points: country.points.map(point => (point.year === ratio.year ? { ...point, value: 8.4 } : point)) } : country
      )
    }
  };
  assert.equal(inequalityWidths(high), null, "oltre i sette quadrati la pagina non disegna una fila tagliata");
});

void test("domanda 1: a pari valore la stessa posizione, detta «a pari merito»", async () => {
  const data = await snapshot();
  const year = must(ratioFigures(data), "classifica").year;
  const italy = must(valueAt(data.ratio.italy, year), "Italia");
  const tied: InequalitySnapshot = {
    ...data,
    ratio: {
      ...data.ratio,
      countries: data.ratio.countries.map(country =>
        country.geo === "FR" ? { ...country, points: country.points.map(point => (point.year === year ? { ...point, value: italy } : point)) } : country
      )
    }
  };
  const ratio = must(ratioFigures(tied), "classifica");
  assert.equal(ratio.italy.tied, true);
  assert.equal(ratio.rows.find(row => row.geo === "FR")?.rank, ratio.italy.rank);
  assert.match(must(inequalityTexts(italian, "it-IT", tied)?.["ineq-ratio-rank"], "posizione"), /a pari merito/);
  assert.equal(inequalityTexts(italian, "it-IT", tied)?.["ineq-rank-value"], `${String(ratio.italy.rank)}ª più alta, a pari merito`);
});

void test("domanda 1: se un paese non ha ancora l'ultima indagine, il confronto resta su quella prima per tutti", async () => {
  const data = await snapshot();
  const latest = must(ratioFigures(data), "classifica").year;
  const late: InequalitySnapshot = {
    ...data,
    ratio: {
      ...data.ratio,
      countries: data.ratio.countries.map(country =>
        country.geo === "MT" ? { ...country, points: country.points.filter(point => point.year < latest) } : country
      )
    }
  };
  assert.equal(ratioFigures(late)?.year, latest - 1);
});

void test("domanda 2: i 27 paesi con nome e cifra dal rapporto più alto, l'Italia sola in primario, l'UE sulla linea", async () => {
  const data = await snapshot();
  const ratio = must(ratioFigures(data), "classifica");
  const texts = must(inequalityTexts(italian, "it-IT", data), "testi");
  const widths = must(inequalityWidths(data), "larghezze");
  const classes = must(inequalityClasses(data), "classi");
  assert.equal(texts["ineq-rank-label"], `La distanza in Italia, fra i 27 paesi dell’UE, nel ${String(ratio.year - 1)}`);
  assert.equal(texts["ineq-rank-value"], `${String(ratio.italy.rank)}ª più alta`);
  assert.equal(texts["ineq-rank-eu-label"], `UE ${two(ratio.eu.value)}\u00a0€`);
  const bars = must(
    rankBars(
      ratio.rows.map(row => row.value),
      ratio.eu.value
    ),
    "barre"
  );
  ratio.rows.forEach((row, index) => {
    const n = String(index + 1);
    assert.ok(must(texts[`ineq-rank-name-${n}`], "nome").length > 0, "ogni paese ha il suo nome");
    assert.equal(texts[`ineq-rank-value-${n}`], `${two(row.value)}\u00a0€`);
    assert.equal(classes[`ineq-rank-row-${n}`], row.geo === ITALY ? "rank-bar is-answer" : "rank-bar");
    assert.equal(widths[`ineq-rank-bar-${n}`], `${String(must(bars.rows[index], "barra").width)}%`);
    const next = ratio.rows[index + 1];
    if (next) assert.ok(row.value >= next.value, "dal più alto");
  });
  assert.equal(widths["ineq-rank-zero"], "0%", "le barre partono da zero");
  assert.equal(widths["ineq-rank-ref"], `${String(bars.reference)}%`);
});

void test("domanda 3: i due capi della linea dell'Italia, dalla prima indagine EU-SILC all'ultima, con gli anni dei redditi", async () => {
  const data = await snapshot();
  const history = must(historyFigures(data), "storia");
  const first = must(data.ratio.italy[0], "prima indagine");
  const last = must(data.ratio.italy.at(-1), "ultima indagine");
  assert.deepEqual(history.from, { year: first.year, value: first.value });
  assert.deepEqual(history.to, { year: last.year, value: last.value });
  const texts = must(inequalityTexts(italian, "it-IT", data), "testi");
  assert.equal(texts["ineq-history-label"], `In Italia, nel ${String(first.year - 1)} e nel ${String(last.year - 1)}`);
  assert.equal(texts["ineq-history-value"], `Da ${two(first.value)}\u00a0€ a ${two(last.value)}\u00a0€`);
  // «Sì» solo se l'ultimo valore è il più basso della serie; altrimenti la nota dice solo il punto più alto.
  const peak = data.ratio.italy.reduce((best, point) => (point.value > best.value ? point : best), first);
  const ending = `${two(peak.value)}\u00a0€, nel ${String(peak.year - 1)}.`;
  assert.equal(
    history.lowest,
    data.ratio.italy.slice(0, -1).every(point => point.value > last.value)
  );
  assert.equal(
    texts["ineq-history-note"],
    history.lowest
      ? `Sì, con alti e bassi: è il valore più basso dal ${String(first.year - 1)}. Il più alto è ${ending}`
      : `In mezzo è salita e scesa: il valore più alto è ${ending}`
  );
  const lower = data.ratio.italy.map((point, index) => (index === 3 ? { ...point, value: last.value } : point));
  const notLowest = must(inequalityTexts(italian, "it-IT", { ...data, ratio: { ...data.ratio, italy: lower } }), "testi");
  assert.match(must(notLowest["ineq-history-note"], "nota"), /^In mezzo è salita e scesa: /, "a pari valore non è il più basso");
  // Nessuna media stimata in vista: restano nella tabella dei dettagli, dichiarate stime del portale.
  for (const [key, text] of Object.entries(texts)) assert.doesNotMatch(text, /stimat/, key);
  const table = must(inequalityTables(italian, "it-IT", data), "tabelle").estimates;
  assert.match(table.caption, /medie stimate dal portale: media × 5 × quota ÷ 100, euro correnti/);
  const estimate = must(estimateAt(data, last.year), "stima");
  assert.equal(table.rows[0]?.[0], String(last.year - 1));
  assert.equal(estimate.bottom, quintileMean(estimate.mean, estimate.bottomShare));
  // Una sola indagine non fa una storia.
  assert.equal(historyFigures({ ...data, ratio: { ...data.ratio, italy: [first] } }), null);
});

void test("domanda 4: cinque pile da sinistra, dal 20% più povero al più ricco, alte quanto le quote pubblicate", async () => {
  const data = await snapshot();
  const shares = must(sharesFigures(data), "quote");
  assert.ok(Math.abs(shares.sum - 100) <= 0.3, `${shares.sum}`);
  assert.deepEqual(TILE_ORDER, ["QU1", "QU2", "QU3", "QU4", "QU5"]);
  const texts = must(inequalityTexts(italian, "it-IT", data), "testi");
  const heights = must(inequalityHeights(data), "altezze");
  const classes = must(inequalityClasses(data), "classi");
  assert.equal(texts["ineq-shares-label"], `In Italia nel ${String(shares.year - 1)} alle 20 persone più ricche su 100 vanno`);
  assert.equal(texts["ineq-shares-value"], `${one(shares.values.QU5)}\u00a0€`);
  const names = ["Le 20 più povere", "Le 20 medio-basse", "Le 20 in mezzo", "Le 20 medio-alte", "Le 20 più ricche"];
  TILE_ORDER.forEach((code, index) => {
    const key = String(index + 1);
    assert.equal(texts[`ineq-share-${key}-name`], names[index]);
    assert.equal(texts[`ineq-share-${key}-value`], `${one(shares.values[code])}\u00a0€`);
    assert.equal(heights[`ineq-pile-${key}`], `calc(${String(shares.values[code])} * var(--coin))`, code);
  });
  // La risposta è la sola pila in primario.
  assert.equal(classes["ineq-pile-5"], "coin-stack is-answer");
  assert.equal(classes["ineq-pile-3"], "coin-stack");
  assert.equal(classes["ineq-pile-1"], "coin-stack");
  // Le quote arrotondate non rifanno il rapporto pubblicato: i dettagli lo dicono con le cifre.
  const rebuilt = numberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(shares.values.QU5 / shares.values.QU1);
  assert.match(must(texts["ineq-shares-rounding"], "arrotondamento"), new RegExp(`fa ${rebuilt}`));
  assert.equal(texts["ineq-shares-note"], "ogni 100\u00a0euro di reddito.");
  const table = must(inequalityTables(italian, "it-IT", data), "tabelle").shares;
  assert.equal(table.rows.length, 6, "i cinque quinti e la somma");
  assert.equal(table.rows[0]?.[0], "Quinto più povero", "nella tabella i nomi di Eurostat, dal più povero");
  assert.equal(table.rows.at(-1)?.[0], "Somma");
});

void test("domanda 5: 100 quadratini per l'Italia e per l'UE nella stessa indagine, le due soglie nella nota", async () => {
  const data = await snapshot();
  const poverty = must(povertyFigures(data), "povertà");
  assert.equal(poverty.italy, valueAt(data.poverty.italy, poverty.year));
  assert.equal(poverty.eu, valueAt(data.poverty.eu27, poverty.year));
  assert.equal(poverty.single, valueAt(data.threshold.A1, poverty.year));
  assert.ok(poverty.family !== null && poverty.family > poverty.single);
  const texts = must(inequalityTexts(italian, "it-IT", data), "frasi");
  assert.equal(texts["ineq-poverty-label"], `Su 100 persone in Italia nel ${String(poverty.year - 1)}, a rischio di povertà`);
  assert.equal(texts["ineq-poverty-value"], "18,6");
  assert.equal(texts["ineq-poverty-it-value"], "18,6 su 100");
  assert.equal(texts["ineq-poverty-eu-value"], "16,3 su 100");
  assert.equal(
    texts["ineq-poverty-note"],
    "Vuol dire un reddito basso rispetto agli altri: per chi vive solo, meno di 13.237\u00a0€ l’anno dopo le tasse; per una coppia con due figli sotto i 14 anni, meno di 27.798\u00a0€."
  );
  assert.match(
    texts["ineq-threshold-family"] ?? "",
    /^Soglie italiane sui redditi 2024 \(indagine 2025\): 13\.237\u00a0€ l’anno per una persona sola, 27\.798\u00a0€ per due adulti con due figli sotto i 14 anni/
  );
  // I quadratini pieni sono la quota arrotondata all'unità, riempiti per colonne di quattro.
  const widths = must(inequalityWidths(data), "larghezze");
  for (const [who, value] of [
    ["it", poverty.italy],
    ["eu", poverty.eu]
  ] as const) {
    const rows = must(unitRows(value), "righe");
    assert.equal(
      rows.reduce((total, count) => total + count, 0),
      Math.round(value)
    );
    rows.forEach((count, index) => {
      assert.equal(widths[`ineq-poverty-${who}-row-${String(index + 1)}`], `${String(count * 4)}%`);
    });
  }
  // Senza la soglia della famiglia la frase lo dice, non scrive uno zero.
  const single = must(inequalityTexts(italian, "it-IT", { ...data, threshold: { ...data.threshold, A2_CH2_LT14: [] } }), "frasi");
  assert.match(single["ineq-threshold-family"] ?? "", /non è disponibile per questa indagine\.$/);
  assert.match(single["ineq-poverty-note"] ?? "", /l’anno dopo le tasse\.$/);
});

void test("un dato mancante è «n.d.» nelle tabelle e un buco nelle linee, mai uno zero; le linee vanno per anno del reddito", async () => {
  const data = await snapshot();
  const panels = inequalityPanels(data);
  const euFirst = must(data.ratio.eu27[0], "UE-27").year;
  const eu = must(
    panels.ratio.lines.find(line => line.id === EU),
    "linea UE-27"
  );
  panels.ratio.years.forEach((year, index) => {
    if (year < euFirst - 1) assert.equal(eu.values[index], null, `${year}`);
  });
  assert.ok(!panels.ratio.lines.some(line => line.values.includes(0)));
  // La prima indagine EU-SILC porta «b» rispetto alla vecchia ECHP: non c'è niente da spezzare lì.
  assert.ok(panels.ratio.lines.every(line => !line.breaks.includes(0)));
  const first = must(data.ratio.italy[0], "Italia").year;
  const last = must(data.ratio.italy.at(-1), "Italia").year;
  assert.equal(panels.ratio.years[0], first - 1);
  assert.equal(panels.ratio.years.at(-1), last - 1);
  const italyRatio = must(
    panels.ratio.lines.find(line => line.id === ITALY),
    "Italia"
  );
  assert.equal(italyRatio.values[0], data.ratio.italy[0]?.value);
  assert.equal(italyRatio.values.at(-1), data.ratio.italy.at(-1)?.value);
  const table = must(inequalityTables(italian, "it-IT", data), "tabelle");
  const row = must(
    table.ratio.rows.find(cells => cells[0] === `${String(first)} (redditi ${String(first - 1)})`),
    "riga con l'anno dell'indagine e, accanto, quello dei redditi"
  );
  if (first < euFirst) assert.equal(row[2], "n.d.");
  assert.equal(table.countries.rows.length, 28, "i 27 paesi e, in fondo, l'UE-27");
  const italy = must(
    panels.poverty.lines.find(line => line.id === ITALY),
    "Italia"
  );
  assert.equal(italy.values.length, panels.poverty.years.length);
  assert.equal(panels.threshold.years.at(-1), must(data.threshold.A1.at(-1), "soglia").year - 1);
});

void test("in inglese ogni frase è tradotta, con le stesse cifre", async () => {
  const data = await snapshot();
  const it = must(inequalityTexts(italian, "it-IT", data), "testi IT");
  const en = must(inequalityTexts(english, "en-GB", data), "testi EN");
  assert.deepEqual(Object.keys(en), Object.keys(it));
  for (const [key, text] of Object.entries(en)) assert.doesNotMatch(text, /\b(indagine|redditi|quinto|soglia|povero|ricco|euro al)\b/i, key);
  assert.match(
    must(en["ineq-lead"], "frase"),
    /^In \d{4} in Italy, for each euro received by the poorest 20% of people, the richest 20% received 5\.13\. In the European Union \(EU\) 4\.62\.$/
  );
});

void test("quinti: arrotondamento pubblicato sopra e sotto 100, zero e dato mancante", async () => {
  const data = await snapshot();
  const latest = must(sharesFigures(data), "quote");
  const withShare = (value: number): InequalitySnapshot => ({
    ...data,
    shares: { ...data.shares, QU1: data.shares.QU1.map(point => (point.year === latest.year ? { ...point, value } : point)) }
  });
  // Sotto e sopra 100 le pile tengono le monete delle quote pubblicate: mai una rinormalizzazione a 100.
  const under = withShare(latest.values.QU1 - 0.1);
  assert.equal(must(sharesFigures(under), "quote").sum, 99.9);
  assert.equal(must(inequalityHeights(under), "altezze")["ineq-pile-5"], `calc(${String(latest.values.QU5)} * var(--coin))`);
  const over = withShare(latest.values.QU1 + 0.1);
  assert.equal(must(sharesFigures(over), "quote").sum, 100.1);
  assert.equal(must(inequalityHeights(over), "altezze")["ineq-pile-5"], `calc(${String(latest.values.QU5)} * var(--coin))`);
  assert.equal(must(inequalityHeights(withShare(0)), "altezze")["ineq-pile-1"], "calc(0 * var(--coin))", "zero non inventa una pila minima");
  const missing = { ...data, shares: { ...data.shares, QU1: [] } };
  assert.equal(inequalityHeights(missing), null, "una quota mancante impedisce la composizione");
  assert.equal(inequalityTexts(italian, "it-IT", missing), null);
});

void test("la pagina servita ha i cinque disegni e nessuna riga a barre di prima, in italiano e in inglese", async () => {
  for (const path of ["../public/disuguaglianza.html", "../public/en/disuguaglianza.html"]) {
    const html = await readFile(new URL(path, import.meta.url), "utf8");
    const main = html.slice(html.indexOf("<main"), html.indexOf("</main>"));
    assert.equal(main.match(/class="ratio-block /g)?.length, 2, path);
    assert.equal(main.match(/class="ratio-track"/g)?.length, 2, path);
    assert.equal(main.match(/class="ratio-track is-base"/g)?.length, 2, path);
    assert.equal(main.match(/class="ratio-brace">/g)?.length, 2, `${path}: la graffa sotto il quadrato del più povero`);
    assert.equal(main.match(/class="ratio-brace" data-lead-width="ineq-ratio-(?:it|eu)"/g)?.length, 2, `${path}: la graffa sotto i quadrati del più ricco`);
    assert.equal(main.match(/data-lead-class="ineq-pile-\d"/g)?.length, 5, path);
    assert.equal(main.match(/class="unit-block /g)?.length, 2, path);
    assert.equal(main.match(/data-lead-class="ineq-rank-row-\d+"/g)?.length, 27, path);
    assert.equal(main.match(/ data-reveal[ >]/g)?.length, 5, path);
    assert.doesNotMatch(main, /bar-row|card-callout|card-caption/, path);
    assert.doesNotMatch(main, /inequality-estimates-chart/, path);
  }
});
