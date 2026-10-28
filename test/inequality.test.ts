// Le cifre di /disuguaglianza ricalcolate dallo snapshot, senza passare dal modello dove si può: la
// risposta di ogni scheda, la differenza dall'UE-27, la posizione dell'Italia, la classifica breve e
// la frase d'apertura scritta nell'HTML. La frase nell'HTML contro lo snapshot la controlla anche
// test/leads.test.ts (deriva); qui si controlla che dica il numero giusto.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  gapPoints,
  giniCardFigure,
  giniRanking,
  inequalityLead,
  latestCommonYear,
  povertyCardFigure,
  rankCardFigure,
  rankFigure,
  rankOrdinal,
  rankingCaption,
  shortRanking,
  signedPoints,
  inequalityFormat
} from "../src/site/inequality-model.ts";
import { translator } from "../src/site/leads.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { isInequalitySnapshot, type InequalityPoint, type InequalitySnapshot } from "../src/site/types.ts";

const it = translator({});
const en = translator(EN);

async function snapshot(): Promise<InequalitySnapshot> {
  const value: unknown = JSON.parse(await readFile(new URL("../public/data/inequality.json", import.meta.url), "utf8"));
  assert.ok(isInequalitySnapshot(value));
  return value;
}

function last(points: readonly InequalityPoint[]): InequalityPoint {
  const point = points.at(-1);
  assert.ok(point, "serie vuota");
  return point;
}

// Il formato italiano a mano: una cifra decimale, la virgola.
const italian = (value: number): string => value.toFixed(1).replace(".", ",");

// La prima scheda non ripete l'indice della frase d'apertura: dice di quanto è cambiato dal primo anno
// all'ultimo, in punti, calcolato sulle cifre mostrate con un decimale.
void test("la risposta della scheda del Gini è la variazione dell'indice italiano dal primo anno, in punti", async () => {
  const data = await snapshot();
  const first = must(data.gini.italy[0], "primo anno del Gini");
  const latest = last(data.gini.italy);
  const tenths = Math.round(latest.value * 10) - Math.round(first.value * 10);
  const sign = tenths > 0 ? "+" : tenths < 0 ? "\u2212" : "";
  assert.deepEqual(giniCardFigure(it, "it-IT", data), {
    label: `Dal ${first.year} al ${latest.year}, indice di Gini del reddito in Italia`,
    value: `${sign}${italian(Math.abs(tenths) / 10)}\u00a0punti`,
    note: "calcolo del portale sulle cifre pubblicate da Eurostat"
  });
});

void test("la risposta della scheda della povertà è l'ultima quota italiana pubblicata, in percentuale", async () => {
  const data = await snapshot();
  const latest = last(data.poverty.italy);
  assert.deepEqual(povertyCardFigure(it, "it-IT", data), {
    label: `${latest.year}, persone a rischio di povertà in Italia`,
    value: `${italian(latest.value)}%`,
    note: ""
  });
});

void test("la differenza dall'UE-27 si fa sulle cifre mostrate, con il segno vero", () => {
  assert.equal(gapPoints(31.0, 29.2), 1.8);
  assert.equal(gapPoints(18.6, 16.3), 2.3);
  assert.equal(gapPoints(29.2, 31.0), -1.8);
  // 32,44 e 30,96 si leggono 32,4 e 31,0: la differenza mostrata è 1,4, non 1,48.
  assert.equal(gapPoints(32.44, 30.96), 1.4);
  const format = inequalityFormat("it-IT");
  assert.equal(signedPoints(it, format, 1.8), "+1,8\u00a0punti");
  assert.equal(signedPoints(it, format, -0.4), "\u22120,4\u00a0punti");
  assert.equal(signedPoints(it, format, 0), "0,0\u00a0punti");
});

void test("la posizione dell'Italia è 1 più gli Stati con un indice mostrato più alto, su tutti gli Stati con il dato", async () => {
  const data = await snapshot();
  const year = last(data.gini.italy).year;
  const values = data.gini.countries.flatMap(country => {
    const point = country.points.find(item => item.year === year);
    return point ? [{ geo: country.geo, value: Math.round(point.value * 10) }] : [];
  });
  const italy = values.find(item => item.geo === "IT");
  assert.ok(italy);
  const expected = 1 + values.filter(item => item.value > italy.value).length;
  const ranking = giniRanking(data, year);
  assert.equal(ranking.rows.length, values.length);
  assert.equal(ranking.rows.find(row => row.geo === "IT")?.rank, expected);
  assert.deepEqual(rankCardFigure(it, "it-IT", data), {
    label: `${year}, posizione dell’Italia per indice di Gini`,
    value: `${expected}ª su ${values.length}`,
    note: ""
  });
  assert.equal(
    rankCardFigure(en, "en-GB", data)?.value,
    `${expected}${expected === 1 ? "st" : expected === 2 ? "nd" : expected === 3 ? "rd" : "th"} of ${values.length}`
  );
  // Dal più alto al più basso, e chi ha la stessa cifra ha la stessa posizione.
  ranking.rows.forEach((row, index) => {
    const previous = ranking.rows[index - 1];
    if (previous === undefined) return;
    assert.ok(previous.value >= row.value);
    if (Math.round(previous.value * 10) === Math.round(row.value * 10)) assert.equal(previous.rank, row.rank);
  });
});

void test("la classifica breve tiene i primi tre, l'Italia e l'ultimo, e i salti contano gli Stati che mancano", async () => {
  const data = await snapshot();
  const ranking = giniRanking(data, last(data.gini.italy).year);
  const lines = shortRanking(ranking.rows);
  const counted = lines.reduce((sum, line) => sum + (line.kind === "gap" ? line.count : 1), 0);
  assert.equal(counted, ranking.rows.length);
  const shown = lines.flatMap(line => (line.kind === "row" ? [line.row.geo] : []));
  assert.deepEqual(
    shown.slice(0, 3),
    ranking.rows.slice(0, 3).map(row => row.geo)
  );
  assert.ok(shown.includes("IT"));
  assert.equal(shown.at(-1), ranking.rows.at(-1)?.geo);
  // Un caso costruito: l'Italia al decimo posto su dodici.
  const rows = Array.from({ length: 12 }, (_, index) => ({ geo: index === 9 ? "IT" : `X${index}`, value: 40 - index, flag: "", rank: index + 1, tied: false }));
  assert.deepEqual(
    shortRanking(rows).map(line => (line.kind === "gap" ? `…${line.count}` : line.row.geo)),
    ["X0", "X1", "X2", "…6", "IT", "…1", "X11"]
  );
});

void test("la frase d'apertura dice l'indice italiano e quello dell'UE-27 dello stesso anno, nelle due lingue", async () => {
  const data = await snapshot();
  const year = latestCommonYear(data.gini.italy, data.gini.eu27);
  assert.ok(year !== null);
  const italy = data.gini.italy.find(point => point.year === year);
  const union = data.gini.eu27.find(point => point.year === year);
  assert.ok(italy && union);
  const comparison = italy.value > union.value ? "più alto" : italy.value < union.value ? "più basso" : "uguale";
  const lead = inequalityLead(it, "it-IT", data);
  assert.ok(lead !== null);
  assert.ok(lead.startsWith(`Nel ${year} (redditi del ${year - 1}) l’indice di Gini dell’Italia è ${italian(italy.value)}: ${comparison}`), lead);
  if (comparison !== "uguale") assert.ok(lead.includes(`(${italian(union.value)})`));
  assert.match(
    inequalityLead(en, "en-GB", data) ?? "",
    new RegExp(`^In ${year} \\(${year - 1} incomes\\) Italy’s Gini index is ${italy.value.toFixed(1).replace(".", "\\.")}`)
  );
  for (const [file, text] of [
    ["../public/disuguaglianza.html", lead],
    ["../public/en/disuguaglianza.html", inequalityLead(en, "en-GB", data)]
  ] as const) {
    const html = await readFile(new URL(file, import.meta.url), "utf8");
    assert.ok(html.includes(`data-lead="inequality">${text ?? ""}</b>`), `${file}: la frase d'apertura`);
  }
});

void test("la didascalia della classifica dice che primo non vuol dire peggiore e che le posizioni sono del portale", () => {
  const caption = rankingCaption(it, 2025);
  assert.match(caption, /non il peggiore/);
  assert.match(caption, /calcolo del portale/);
});

void test("a pari merito la risposta lo dice: nel 2023 Italia e Spagna hanno lo stesso indice", async () => {
  const data = await snapshot();
  const ranking = giniRanking(data, 2023);
  const italy = ranking.rows.find(row => row.geo === "IT");
  const spain = ranking.rows.find(row => row.geo === "ES");
  assert.ok(italy && spain);
  assert.equal(Math.round(italy.value * 10), Math.round(spain.value * 10), "Italia e Spagna 2023 con la stessa cifra");
  assert.equal(italy.rank, spain.rank);
  assert.ok(italy.tied);
  assert.equal(rankFigure(it, "it-IT", ranking).value, `${italy.rank}ª su ${ranking.rows.length}, a pari merito`);
  assert.equal(rankFigure(en, "en-GB", ranking).value, `${rankOrdinal("en-GB", italy.rank)} of ${ranking.rows.length}, tied`);
});

void test("l'ordinale della posizione segue la lingua", () => {
  assert.equal(rankOrdinal("it-IT", 8), "8ª");
  assert.deepEqual(
    [1, 2, 3, 4, 8, 11, 12, 13, 21, 22, 23].map(rank => rankOrdinal("en-GB", rank)),
    ["1st", "2nd", "3rd", "4th", "8th", "11th", "12th", "13th", "21st", "22nd", "23rd"]
  );
});
