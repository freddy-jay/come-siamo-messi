import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { roundedLimit } from "../src/site/answer-bars.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import {
  EU,
  ITALY,
  QUINTILES,
  STORY_YEARS,
  estimateAt,
  historyFigures,
  inequalityPanels,
  inequalityTables,
  inequalityTexts,
  inequalityWidths,
  lastCommonYear,
  percentChange,
  povertyFigures,
  quintileMean,
  ratioFigures,
  sharesFigures
} from "../src/site/inequality-model.ts";
import { isInequalitySnapshot, type InequalityPoint, type InequalitySnapshot } from "../src/site/types.ts";

// /disuguaglianza sul modello A2 (consegna in docs/design/developer-handoff, «Disuguaglianza»): ogni
// cifra della pagina esce da src/site/inequality-model.ts su inequality.json. Qui i conti si rifanno a
// mano sullo snapshot, e i casi della consegna (S80/S20 distinto dai percentili; cinque quote su 100;
// medie dei quinti dichiarate stime nominali; indagine e reddito distinguibili; soglia di povertà per
// tipo di famiglia) su snapshot veri e finti.
const italian = translator({});
const english = translator(EN);

async function snapshot(): Promise<InequalitySnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/inequality.json", import.meta.url), "utf8"));
  assert.ok(isInequalitySnapshot(parsed), "inequality.json nella forma del tipo");
  return parsed;
}

const valueAt = (points: readonly InequalityPoint[], year: number): number | undefined => points.find(point => point.year === year)?.value;

void test("la media stimata di un quinto è media nazionale × quota / 100 × 5, e ritrova le cifre della consegna", () => {
  // I valori di evidence/social: reddito medio 17.914 € (indagine 2014) e 25.011 € (2025), quote 6,8 e
  // 39,3 (2014), 7,5 e 38,7 (2025).
  assert.equal(quintileMean(17914, 6.8), 6091);
  assert.equal(quintileMean(25011, 7.5), 9379);
  assert.equal(quintileMean(17914, 39.3), 35201);
  assert.equal(quintileMean(25011, 38.7), 48396);
  assert.equal(percentChange(6091, 9379), 54);
  assert.equal(percentChange(0, 10), null, "nessuna percentuale su una base non positiva");
});

void test("domanda 1: l'ultima indagine di tutti i 27 paesi e dell'UE-27, l'Italia in classifica dal rapporto più alto", async () => {
  const data = await snapshot();
  const ratio = must(ratioFigures(data), "classifica");
  for (const country of data.ratio.countries) assert.ok(valueAt(country.points, ratio.year) !== undefined, country.geo);
  assert.equal(ratio.rows.length, 27);
  const italy = must(valueAt(data.ratio.italy, ratio.year), "Italia");
  assert.equal(ratio.italy.value, italy);
  assert.equal(ratio.italy.rank, 1 + ratio.rows.filter(row => Math.round(row.value * 100) > Math.round(italy * 100)).length);
  assert.equal(ratio.eu.value, valueAt(data.ratio.eu27, ratio.year));
  const texts = must(inequalityTexts(italian, "it-IT", data), "testi");
  assert.match(
    must(texts["ineq-lead"], "frase"),
    new RegExp(`^Con i redditi del ${String(ratio.year - 1)} \\(indagine ${String(ratio.year)}\\), il 20% più ricco`)
  );
  assert.match(must(texts["ineq-ratio-label"], "etichetta"), new RegExp(`indagine ${String(ratio.year)} \\(redditi ${String(ratio.year - 1)}\\)$`));
  assert.match(must(texts["ineq-ratio-note"], "nota"), /posizione calcolata dal portale/);
  // S80/S20 non è un percentile: nessuna frase lo dice tale.
  for (const text of Object.values(texts)) assert.doesNotMatch(text, /percentile/);
  // La scala parte da zero e contiene tutti i 27 paesi, non solo le due righe.
  const limit = roundedLimit([ratio.eu.value, ...ratio.rows.map(row => row.value)]);
  assert.ok(ratio.rows.every(row => row.value <= limit));
  const widths = must(inequalityWidths(data), "larghezze");
  assert.equal(widths["ineq-ratio-it"], `${String(Math.round((italy / limit) * 1000) / 10)}%`);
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
  assert.match(must(inequalityTexts(italian, "it-IT", tied)?.["ineq-ratio-note"], "nota"), /a pari merito/);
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

void test("domanda 2: dodici indagini, medie stimate dalla formula, la prima indagine EU-SILC nella nota", async () => {
  const data = await snapshot();
  const history = must(historyFigures(data), "storia");
  const last = must(lastCommonYear([data.ratio.italy, data.meanIncome, data.shares.QU1, data.shares.QU5]), "ultimo anno");
  assert.equal(history.to.year, last);
  assert.equal(history.from.year, last - (STORY_YEARS - 1));
  const mean = must(valueAt(data.meanIncome, history.from.year), "media");
  assert.equal(history.from.bottom, quintileMean(mean, must(valueAt(data.shares.QU1, history.from.year), "QU1")));
  assert.equal(history.ratioTo, valueAt(data.ratio.italy, last));
  assert.equal(history.first.year, data.ratio.italy[0]?.year);
  const texts = must(inequalityTexts(italian, "it-IT", data), "testi");
  assert.match(must(texts["ineq-history-label"], "etichetta"), new RegExp(`euro correnti, redditi ${String(history.from.year - 1)} e ${String(last - 1)}$`));
  assert.match(must(texts["ineq-history-callout"], "limite"), /stime del portale.*non corretti per l’inflazione/);
  assert.match(must(texts["ineq-history-note"], "nota"), new RegExp(`Nella prima indagine EU-SILC, nel ${String(history.first.year)}`));
});

void test("domanda 3: cinque quote che sommano 100 su una scala da zero, il quinto più ricco è la risposta", async () => {
  const data = await snapshot();
  const shares = must(sharesFigures(data), "quote");
  assert.ok(Math.abs(shares.sum - 100) <= 0.3, `${shares.sum}`);
  const texts = must(inequalityTexts(italian, "it-IT", data), "testi");
  assert.equal(texts["ineq-shares-value"], `${shares.values.QU5.toFixed(1).replace(".", ",")}\u00a0€`);
  const limit = Math.max(100, shares.sum);
  const widths = must(inequalityWidths(data), "larghezze");
  assert.equal(widths["ineq-share-total"], "100%");
  let remaining = shares.sum;
  QUINTILES.forEach((code, index) => {
    remaining -= shares.values[code];
    assert.equal(widths[`ineq-share-${String(index + 1)}-offset`], `${String(Math.round(remaining * 10) / 10)}%`);
    assert.equal(widths[`ineq-share-${String(index + 1)}`], `${String(Math.round((shares.values[code] / limit) * 1000) / 10)}%`, code);
  });
  const table = must(inequalityTables(italian, "it-IT", data), "tabelle").shares;
  assert.equal(table.rows.length, 6, "i cinque quinti e la somma");
  assert.equal(table.rows.at(-1)?.[0], "Somma");
});

void test("domanda 4: rischio di povertà di Italia e UE-27 nella stessa indagine, soglia della persona sola e della famiglia", async () => {
  const data = await snapshot();
  const poverty = must(povertyFigures(data), "povertà");
  assert.equal(poverty.italy, valueAt(data.poverty.italy, poverty.year));
  assert.equal(poverty.eu, valueAt(data.poverty.eu27, poverty.year));
  assert.equal(poverty.single, valueAt(data.threshold.A1, poverty.year));
  assert.ok(poverty.family !== null && poverty.family > poverty.single);
  const texts = must(inequalityTexts(italian, "it-IT", data), "frasi");
  assert.match(texts["ineq-threshold-example"] ?? "", /Per una persona sola/);
  assert.match(texts["ineq-threshold-family"] ?? "", /due adulti con due figli sotto i 14 anni/);
  assert.equal(texts["ineq-poverty-it-value"], "18,6%");
  assert.equal(texts["ineq-poverty-eu-value"], "16,3%");
});

void test("un dato mancante è «n.d.» nelle tabelle e un buco nelle linee, mai uno zero", async () => {
  const data = await snapshot();
  const panels = inequalityPanels(data);
  const euFirst = must(data.ratio.eu27[0], "UE-27").year;
  const eu = must(
    panels.ratio.lines.find(line => line.id === EU),
    "linea UE-27"
  );
  panels.ratio.years.forEach((year, index) => {
    if (year < euFirst) assert.equal(eu.values[index], null, `${year}`);
  });
  assert.ok(!panels.ratio.lines.some(line => line.values.includes(0)));
  // La prima indagine EU-SILC porta «b» rispetto alla vecchia ECHP: non c'è niente da spezzare lì.
  assert.ok(panels.ratio.lines.every(line => !line.breaks.includes(0)));
  const table = must(inequalityTables(italian, "it-IT", data), "tabelle");
  const first = must(data.ratio.italy[0], "Italia").year;
  const row = must(
    table.ratio.rows.find(cells => cells[0] === `${String(first)} (redditi ${String(first - 1)})`),
    "riga con l'anno dell'indagine e, accanto, quello dei redditi"
  );
  if (first < euFirst) assert.equal(row[2], "n.d.");
  assert.equal(table.countries.rows.length, 28, "i 27 paesi e, in fondo, l'UE-27");
  // Le medie stimate stanno sull'anno del reddito.
  assert.equal(panels.estimates.years.at(-1), must(estimateAt(data, must(data.meanIncome.at(-1), "media").year), "stima").year - 1);
  const italy = must(
    panels.poverty.lines.find(line => line.id === ITALY),
    "Italia"
  );
  assert.equal(italy.values.length, panels.poverty.years.length);
});

void test("in inglese ogni frase è tradotta, con le stesse cifre", async () => {
  const data = await snapshot();
  const it = must(inequalityTexts(italian, "it-IT", data), "testi IT");
  const en = must(inequalityTexts(english, "en-GB", data), "testi EN");
  assert.deepEqual(Object.keys(en), Object.keys(it));
  for (const [key, text] of Object.entries(en)) assert.doesNotMatch(text, /\b(indagine|redditi|quinto|soglia|rapporto è)\b/, key);
  assert.match(must(en["ineq-lead"], "frase"), /^On \d{4} incomes \(\d{4} survey\), the richest 20%/);
});

void test("quinti: arrotondamento pubblicato sopra e sotto 100, zero e dato mancante", async () => {
  const data = await snapshot();
  const latest = must(sharesFigures(data), "quote");
  for (const delta of [-0.1, 0.1]) {
    const changed = {
      ...data,
      shares: {
        ...data.shares,
        QU1: data.shares.QU1.map(point => (point.year === latest.year ? { ...point, value: latest.values.QU1 + delta } : point))
      }
    };
    const figures = must(sharesFigures(changed), "quote arrotondate");
    const widths = must(inequalityWidths(changed), "larghezze");
    assert.equal(figures.sum, 100 + delta, "la somma pubblicata resta diversa da 100");
    assert.equal(widths["ineq-share-total"], delta > 0 ? "99.9%" : "100%", "totale ufficiale, sulla stessa scala delle parti");
    assert.equal(widths["ineq-share-5-offset"], "0%");
    const texts = must(inequalityTexts(italian, "it-IT", changed), "testi");
    assert.equal(texts["ineq-shares-scale-high"], delta > 0 ? "100,1\u00a0€" : "100\u00a0€");
    assert.match(must(texts["ineq-shares-note"], "nota"), delta > 0 ? /100,1/ : /99,9/);
  }
  const zero = {
    ...data,
    shares: {
      ...data.shares,
      QU1: data.shares.QU1.map(point => (point.year === latest.year ? { ...point, value: 0 } : point)),
      QU5: data.shares.QU5.map(point => (point.year === latest.year ? { ...point, value: latest.values.QU5 + latest.values.QU1 } : point))
    }
  };
  assert.equal(inequalityWidths(zero)?.["ineq-share-1"], "0%", "zero non inventa una barra minima");
  assert.equal(inequalityWidths({ ...data, shares: { ...data.shares, QU1: [] } }), null, "una quota mancante impedisce la composizione");
});
