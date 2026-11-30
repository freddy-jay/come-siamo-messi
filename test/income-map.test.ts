import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { OfficialHostError, SnapshotShapeError } from "../scripts/errors.ts";
import { officialSourceUrl } from "../scripts/official-fetch.ts";
import {
  ISTAT_HOST,
  UNASSIGNED,
  buildIncomeMap,
  parsePlacesCsv,
  quintileBreaks,
  shapePath,
  snapRing,
  validateIncomeMap,
  type ShapeRecord
} from "../scripts/sync-income-map.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import {
  binOf,
  incomeMapTexts,
  legendLabels,
  meanOf,
  municipalitiesTable,
  municipalityText,
  nationalFigures,
  postcodesTable,
  rankedRegions,
  regionsTable
} from "../src/site/income-map-model.ts";
import { translator } from "../src/site/leads.ts";
import { escapeHtml } from "../src/site/text.ts";
import { isIncomeMapRegionSnapshot, isIncomeMapSnapshot, type IncomeMapRegionSnapshot, type IncomeMapSnapshot } from "../src/site/types.ts";

async function readJson(path: string): Promise<unknown> {
  const parsed: unknown = JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
  return parsed;
}

async function readItaly(): Promise<IncomeMapSnapshot> {
  const parsed = await readJson("../public/data/income-map.json");
  if (!isIncomeMapSnapshot(parsed)) throw new SnapshotShapeError("income-map.json", "income-map.json non ha la forma attesa");
  return parsed;
}

async function readRegion(code: string): Promise<IncomeMapRegionSnapshot> {
  const parsed = await readJson(`../public/data/income-map/${code}.json`);
  if (!isIncomeMapRegionSnapshot(parsed)) throw new SnapshotShapeError(code, `income-map/${code}.json non ha la forma attesa`);
  return parsed;
}

const HEADER =
  "Anno di imposta;Codice catastale;Codice Istat Comune;Denominazione Comune;Sigla Provincia;Regione;Codice Istat Regione;Reddito complessivo - Frequenza;Reddito complessivo - Ammontare in euro;";

void test("il CSV del MEF: celle vuote restano null, la riga senza comune resta a parte, l'anno sbagliato ferma", () => {
  const csv = [
    HEADER,
    "2024;A001;028001;ABANO TERME;PD;Veneto;05;100;2500000;",
    "2024;B002;028002;PICCOLO;PD;Veneto;05;;;",
    "2024;0;0;0;0;Mancante/errata;0;10;50000;"
  ].join("\r\n");
  const rows = parsePlacesCsv(csv, 2024);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { municipality: "028001", region: "05", province: "PD", postcode: null, taxpayers: 100, amount: 2500000 });
  const empty = must(rows[1], "riga con le celle vuote");
  assert.equal(empty.taxpayers, null, "una cella vuota non è zero");
  assert.equal(empty.amount, null);
  assert.equal(rows[2]?.municipality, UNASSIGNED);
  assert.throws(() => parsePlacesCsv(csv, 2023), SnapshotShapeError);
  assert.throws(() => parsePlacesCsv("Anno di imposta;Codice Istat Comune\n2024;028001", 2024), SnapshotShapeError, "senza le colonne del reddito complessivo");
});

void test("i contorni: la griglia toglie i vertici ripetuti e due confinanti restano sullo stesso confine", () => {
  const frame = { west: 0, north: 10_000 };
  const ring = [
    [0, 10_000],
    [90, 10_000],
    [1000, 10_000],
    [1000, 9000],
    [0, 9000],
    [0, 10_000]
  ] as const;
  assert.deepEqual(snapRing(ring, frame, 1), [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4]
  ]);
  assert.equal(shapePath([ring], frame, 1), "M0 0l4 0 0 4 -4 0z");
  assert.deepEqual(snapRing([ring[0], ring[1], ring[0]], frame, 1), [], "un anello più piccolo della griglia sparisce");
  assert.deepEqual(quintileBreaks([10_040, 20_000, 30_000, 40_000, 50_000]), [20_000, 30_000, 40_000, 50_000]);
});

void test("lo snapshot costruito somma i comuni nella regione e tiene i CAP nel loro comune", () => {
  const square = (west: number): ShapeRecord["rings"] => [
    [
      [west, 2000],
      [west + 1000, 2000],
      [west + 1000, 1000],
      [west, 1000]
    ]
  ];
  const files = buildIncomeMap({
    municipalities: [
      { municipality: "001001", region: "01", province: "TO", postcode: null, taxpayers: 100, amount: 2_000_000 },
      { municipality: "001002", region: "01", province: "TO", postcode: null, taxpayers: null, amount: null },
      { municipality: UNASSIGNED, region: "00", province: "0", postcode: null, taxpayers: 5, amount: 1000 }
    ],
    postcodes: [{ municipality: "001001", region: "01", province: "TO", postcode: "10121", taxpayers: 40, amount: 1_000_000 }],
    regionShapes: [{ fields: { COD_REG: "1", DEN_REG: "Piemonte" }, rings: [[...(square(0)[0] ?? []), [2000, 1000]]] }],
    municipalityShapes: [
      { fields: { PRO_COM_T: "001001", COMUNE: "Alfa" }, rings: square(0) },
      { fields: { PRO_COM_T: "001002", COMUNE: "Beta" }, rings: square(1000) }
    ],
    fetchedAt: "2026-11-30T00:00:00.000Z"
  });
  const region = must(files.italy.regions[0], "regione");
  assert.equal(region.taxpayers, 100);
  assert.equal(region.unpublished, 1);
  assert.deepEqual(files.italy.unassigned, { taxpayers: 5, amount: 1000 });
  assert.deepEqual(files.italy.unmatched, { withoutShape: 0, withoutData: 0 });
  const places = must(files.regions[0], "file della regione").municipalities;
  assert.deepEqual(places[0]?.postcodes, [{ code: "10121", taxpayers: 40, amount: 1_000_000 }]);
  assert.equal(must(places[1], "secondo comune").taxpayers, null);
});

void test("i confini si scaricano solo da istat.it", () => {
  assert.equal(officialSourceUrl("https://www.istat.it/storage/x.zip", ISTAT_HOST).hostname, "www.istat.it");
  assert.throws(() => officialSourceUrl("https://istat.it.example.org/x.zip", ISTAT_HOST), OfficialHostError);
  assert.throws(() => officialSourceUrl("http://www.istat.it/x.zip", ISTAT_HOST), OfficialHostError);
});

void test("income-map.json: venti regioni, ognuna la somma dei suoi comuni, e i file passano la validazione", async () => {
  const italy = await readItaly();
  const regions = await Promise.all(italy.regions.map(region => readRegion(region.code)));
  validateIncomeMap({ italy, regions });
  assert.equal(italy.regions.length, 20);
  assert.deepEqual(italy.unmatched, { withoutShape: 0, withoutData: 0 }, "ogni comune del MEF ha il suo contorno ISTAT");
  for (const region of italy.regions) {
    const file = must(
      regions.find(item => item.code === region.code),
      region.name
    );
    const published = file.municipalities.filter(place => meanOf(place) !== null);
    assert.equal(
      published.reduce((sum, place) => sum + (place.taxpayers ?? 0), 0),
      region.taxpayers,
      `${region.name}: contribuenti`
    );
    assert.equal(
      published.reduce((sum, place) => sum + (place.amount ?? 0), 0),
      region.amount,
      `${region.name}: ammontare`
    );
    assert.equal(file.municipalities.length, region.municipalities);
    assert.ok(
      file.municipalities.every(place => place.shape?.startsWith("M") === true),
      `${region.name}: ogni comune ha un contorno`
    );
  }
  const rome = must(
    regions.flatMap(file => file.municipalities).find(place => place.name === "Roma"),
    "Roma"
  );
  assert.ok((rome.postcodes ?? []).length > 50, "Roma è pubblicata anche per CAP");
});

void test("i gruppi di colore: una media pari a una soglia sta nel gruppo sopra, un dato mancante è fuori scala", async () => {
  const italy = await readItaly();
  const [a, , , d] = italy.breaks;
  assert.equal(binOf(italy.breaks, null), 0);
  assert.equal(binOf(italy.breaks, a - 1), 1);
  assert.equal(binOf(italy.breaks, a), 2);
  assert.equal(binOf(italy.breaks, d), 5);
  assert.equal(meanOf({ taxpayers: null, amount: null }), null);
  assert.equal(meanOf({ taxpayers: 0, amount: 0 }), null, "nessun contribuente: nessuna media");
  assert.equal(legendLabels(translator({}), "it-IT", italy).length, 5);
});

void test("la risposta della mappa è già nelle due pagine, con le cifre dello snapshot, e la domanda è la terza di quattro", async () => {
  const italy = await readItaly();
  const order = rankedRegions(italy);
  const top = must(order[0], "prima regione");
  for (const [page, lang] of [
    ["../public/redditi.html", "it"],
    ["../public/en/redditi.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const t = lang === "it" ? translator({}) : translator(EN);
    const texts = must(incomeMapTexts(t, lang === "it" ? "it-IT" : "en-GB", italy), "frasi della mappa");
    for (const [name, text] of Object.entries(texts))
      assert.ok(html.includes(`data-lead="${name}">${escapeHtml(text)}<`), `${page}: data-lead="${name}" dice «${text}»`);
    assert.ok(texts["inc-map-label"]?.includes(top.name));
    const ids = ["eta", "territori", "posizione"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!ids.includes(-1) && ids.every((at, index) => index === 0 || at > (ids[index - 1] ?? 0)), `${page}: età, territori, classe`);
    for (const n of [1, 2, 3, 4]) assert.match(html, lang === "it" ? new RegExp(`Domanda ${n} di 4`) : new RegExp(`Question ${n} of 4`));
    assert.match(html, /ISTAT/, `${page}: i confini hanno la loro fonte`);
    assert.match(html, lang === "it" ? /non il reddito reale/ : /not actual income/, `${page}: reddito dichiarato, detto fuori dai dettagli`);
  }
});

void test("le tabelle: regioni in ordine di media, comuni senza dato in fondo come «n.d.», CAP solo dove pubblicati", async () => {
  const italy = await readItaly();
  const t = translator({});
  const regions = regionsTable(t, "it-IT", italy);
  assert.equal(regions.rows.length, 20);
  assert.equal(regions.rows[0]?.[0], rankedRegions(italy)[0]?.name);
  const lazio = await readRegion("12");
  const rome = must(
    lazio.municipalities.find(place => place.name === "Roma"),
    "Roma"
  );
  assert.equal(must(postcodesTable(t, "it-IT", italy, rome), "CAP di Roma").rows.length, rome.postcodes?.length);
  const small = must(
    lazio.municipalities.find(place => place.postcodes === undefined),
    "un comune senza CAP"
  );
  assert.equal(postcodesTable(t, "it-IT", italy, small), null);
  const withMissing = { ...lazio, municipalities: [{ ...small, taxpayers: null, amount: null }, rome] };
  const table = municipalitiesTable(t, "it-IT", italy, withMissing);
  assert.deepEqual(table.rows.at(-1)?.slice(1), ["n.d.", "n.d."]);
  const region = must(
    italy.regions.find(item => item.code === "12"),
    "Lazio"
  );
  const missing = municipalityText(t, "it-IT", italy, region, { ...small, taxpayers: null, amount: null });
  assert.match(missing.title, /dato non pubblicato/);
  assert.ok(nationalFigures(italy).taxpayers > 35e6);
});
