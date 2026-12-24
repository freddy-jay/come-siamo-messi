import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  buildSnapshot,
  findDocumentIds,
  readPortalDocument,
  referenceQuarter,
  syncWealth,
  validateSnapshot,
  GROUPS,
  type WealthSnapshotCheck,
  type Workbook,
  type ThresholdCode
} from "../scripts/sync-wealth.ts";
import { isInflationSnapshot, isWealthSnapshot, type InflationSnapshot, type WealthSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError, SourceBodyError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { SITE_DOMAIN, SITE_ORIGIN } from "../scripts/site.ts";
import { escapeRegExp } from "./regexp-helpers.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { escapeHtml, numberFormat } from "../src/site/text.ts";
import {
  assetParts,
  concentrationOf,
  historyLine,
  historySeries,
  latestConcentration,
  latestMedianRow,
  latestThresholds,
  placementText,
  topShareSpan,
  placeWealth,
  realHistory,
  wealthHeights,
  wealthPanel,
  wealthTables,
  wealthTexts,
  wealthWidths
} from "../src/site/wealth-model.ts";

// La forma del JSON che la pagina del portale riceve: il riquadro REPOSITORY elenca i documenti per
// lingua e cartella, e sta annidato fra capitoli, righe e colonne insieme ad altri riquadri.
const SAMPLE_PAGE = {
  id: 522,
  dataRiferimento: "30.06.2026",
  content: {
    chapters: [
      { sections: [{ rows: [{ columns: [{ widgets: [{ component: "TEXT", text: { IT: "…" } }] }] }] }] },
      { sections: [{ rows: [{ columns: [{ widgets: [{ component: "REPOSITORY", items: { EN: { "80": [1727] }, IT: { "80": [1728, 1728] } } }] }] }] }] },
      {
        sections: [
          { rows: [{ columns: [{ widgets: [{ component: "ACCORDION", elements: [{ component: "REPOSITORY", items: { IT: { "80": [1261] } } }] }] }] }] }
        ]
      },
      { sections: [{ rows: [{ columns: [{ widgets: [{ component: "CHART", reportId: 99, items: { IT: { "1": [7] } } }] }] }] }] }
    ]
  }
} as const;

void test("findDocumentIds trova i documenti italiani della pagina ufficiale, e si ferma se non ce ne sono", () => {
  assert.deepEqual(findDocumentIds(SAMPLE_PAGE), [1728, 1261], "l'edizione corrente prima delle precedenti, in italiano, senza ripetizioni");
  assert.throws(() => findDocumentIds({ content: { chapters: [] } }), /Nessun documento/);
});

void test("la pagina dichiara il trimestre a cui deve arrivare il foglio", () => {
  assert.deepEqual(referenceQuarter(SAMPLE_PAGE), { year: 2026, quarter: 2 });
  assert.throws(() => referenceQuarter({ dataRiferimento: "15.05.2026" }), /trimestre di riferimento/);
  assert.throws(() => referenceQuarter({}), /trimestre di riferimento/);
});

void test("un documento del portale è un nome con il contenuto in base64", () => {
  const workbook = readPortalDocument({ fileName: "documents/dataset/docfile_1.xlsx", fileContent: Buffer.from("PK").toString("base64") });
  assert.equal(workbook.content.toString(), "PK");
  assert.throws(() => readPortalDocument({ fileName: "x.xlsx" }), /formato della fonte/);
});

void test("una pagina di rifiuto del portale ferma la sincronizzazione senza toccare lo snapshot", async () => {
  const output = fileURLToPath(new URL("./non-deve-esistere-wealth.json", import.meta.url));
  const fetchImpl: typeof fetch = () => Promise.resolve(new Response("<html><title>Request Rejected</title></html>"));
  await assert.rejects(syncWealth({ output, fetchImpl }), SourceBodyError);
  await assert.rejects(readFile(output), /ENOENT/);
});

void test("buildSnapshot legge le soglie ufficiali con le chiavi DWA correnti e precedenti", () => {
  const thresholds: readonly (readonly [ThresholdCode, string])[] = [
    ["Q2", "26.0162441650999"],
    ["Q3", "129.272775336174"],
    ["D6", "178.262418528845"],
    ["D7", "233.752517825048"],
    ["D8", "321.476358459867"],
    ["D9", "463.431320289327"],
    ["D10", "766.481053431952"]
  ];
  for (const format of ["current", "legacy"] as const) {
    const header = ["Item", "Demographics", "Breakdown", "Level", "Unit", "series_key", "2026 Q1"];
    const sheets: Workbook = new Map([
      ["1_indicatori", [header, [null, null, null, null, "EUR", "DWA.Q.IT.S14.N.LE.NWA._Z.EUR_MD.S.N", "178262.418528845"]]],
      ["2_totali", [header, [null, null, null, null, "EUR Millions", "DWA.Q.IT.S14.N.LE.NWA._Z.EUR.S.N", "11294705.916131"]]],
      ["3_per_decile_ricchezza", [header]],
      [
        "6_threshold_decili",
        [
          header,
          ...thresholds.map(([code, value]) => [
            "Net Wealth",
            "Net wealth deciles",
            code,
            "Total",
            "EUR Thousand",
            format === "current" ? `DWA.Q.IT.S14.N.LE.NWA.${code}.EUR_T.S.N` : `DWA.Q.IT.S14.N.TH.NWA.${code}.EUR.S.N`,
            value
          ])
        ]
      ]
    ]);
    const snapshot = buildSnapshot(sheets, { fileUrl: "https://www.bancaditalia.it/test.xlsx", retrievedAt: "2026-09-13T00:00:00Z" });
    assert.deepEqual(snapshot.thresholds, [{ year: 2026, p20: 26016, p40: 129273, p50: 178262, p60: 233753, p70: 321476, p80: 463431, p90: 766481 }], format);
    assert.equal(snapshot.coverage.latestQuarter, 1);
  }
});

void test("validateSnapshot rifiuta la perdita di tutte le soglie durante il sync", () => {
  assert.throws(() => {
    validateSnapshot({ series: [{ year: 2026, netWealth: 100, totalAssets: 110, totalLiabilities: 10, medianWealth: 50 }], thresholds: [], groups: [] });
  }, /senza soglie/);
});

void test("validateSnapshot rifiuta identità contabili violate e soglie non crescenti", () => {
  const good: WealthSnapshotCheck = {
    series: [{ year: 2024, netWealth: 100, totalAssets: 110, totalLiabilities: 10, medianWealth: 50 }],
    thresholds: [{ year: 2024, p20: 5, p40: 30, p50: 50, p60: 60, p70: 70, p80: 80, p90: 90 }],
    groups: []
  };
  assert.doesNotThrow(() => {
    validateSnapshot(good);
  });

  const firstSeries = must(good.series[0], "good.series[0]");
  const brokenIdentity: WealthSnapshotCheck = { ...good, series: [{ ...firstSeries, totalAssets: 200 }] };
  assert.throws(() => {
    validateSnapshot(brokenIdentity);
  }, /Identità/);

  const firstThreshold = must(good.thresholds[0], "good.thresholds[0]");
  const brokenThresholds: WealthSnapshotCheck = { ...good, thresholds: [{ ...firstThreshold, p60: 40 }] };
  assert.throws(() => {
    validateSnapshot(brokenThresholds);
  }, /Soglie/);
});

async function readPrices(): Promise<InflationSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(new URL("../public/data/inflation.json", import.meta.url), "utf8"));
  assert.ok(isInflationSnapshot(parsed));
  return parsed;
}

async function readWealthSnapshot(): Promise<WealthSnapshot> {
  const path = fileURLToPath(new URL("../public/data/wealth.json", import.meta.url));
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isWealthSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot wealth.json non nella forma attesa");
  return parsed;
}

void test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const data = await readWealthSnapshot();
  assert.match(new URL(data.source.url).hostname, /(^|\.)bancaditalia\.it$/);
  if (data.source.fileUrl) assert.match(new URL(data.source.fileUrl).hostname, /(^|\.)bancaditalia\.it$/);
  assert.ok(data.source.note.toLowerCase().includes("non proviene da bdap"));
  assert.ok(data.source.note.toLowerCase().includes("sperimentali"), "la fonte le classifica sperimentali e va detto");

  const years = data.series.map(row => row.year);
  assert.deepEqual(
    years,
    [...years].sort((left, right) => left - right)
  );
  assert.equal(new Set(years).size, years.length);
  assert.equal(data.coverage.startYear, 2010, "i conti distributivi partono dal quarto trimestre 2010");
  assert.ok(data.coverage.latestYear >= 2024);

  for (const row of data.series) {
    // netWealth/totalAssets/totalLiabilities possono mancare per anno nel tipo condiviso
    // (src/site/types.ts): il codice originale li dava per scontati non nulli, quindi qui
    // un valore mancante fa fallire il test con must() invece di scivolare in un confronto
    // silenzioso — vedi behaviourRisk.
    const netWealth = must(row.netWealth, `netWealth ${row.year}`);
    assert.ok(netWealth > 5e12 && netWealth < 30e12, `Ricchezza netta fuori scala nel ${row.year}: ${netWealth}`);
    const totalAssets = must(row.totalAssets, `totalAssets ${row.year}`);
    const totalLiabilities = must(row.totalLiabilities, `totalLiabilities ${row.year}`);
    assert.ok(Math.abs(totalAssets - totalLiabilities - netWealth) <= netWealth * 0.005, `Identità attività−passività≠netto violata nel ${row.year}`);
    const deposits = must(row.deposits, `deposits ${row.year}`);
    assert.ok(deposits > 5e11 && deposits < 5e12, `Depositi fuori scala nel ${row.year}: ${deposits}`);
    const housing = must(row.housing, `housing ${row.year}`);
    assert.ok(housing > netWealth * 0.3, `Le case dovrebbero essere la voce più grande, nel ${row.year} non tornano`);
    const medianWealth = must(row.medianWealth, `medianWealth ${row.year}`);
    const meanPerHousehold = must(row.perHousehold.netWealth, `perHousehold.netWealth ${row.year}`);
    assert.ok(medianWealth > 0 && medianWealth < meanPerHousehold, `La mediana deve stare sotto la media nel ${row.year}`);
    const households = must(row.households, `households ${row.year}`);
    assert.ok(households > 20e6 && households < 32e6, `Numero di famiglie implausibile nel ${row.year}: ${households}`);
  }

  // Le soglie devono crescere col percentile e la soglia della metà (p50) è la mediana.
  const PERCENTILE_KEYS = ["p20", "p40", "p50", "p60", "p70", "p80", "p90"] as const;
  assert.ok(data.thresholds.length >= 10);
  for (const row of data.thresholds) {
    for (let i = 1; i < PERCENTILE_KEYS.length; i += 1) {
      const currentKey = must(PERCENTILE_KEYS[i], "PERCENTILE_KEYS[i]");
      const previousKey = must(PERCENTILE_KEYS[i - 1], "PERCENTILE_KEYS[i-1]");
      assert.ok(row[currentKey] > row[previousKey], `Soglie non crescenti nel ${row.year}`);
    }
    const median = data.series.find(item => item.year === row.year)?.medianWealth;
    if (median) assert.ok(Math.abs(row.p50 - median) / median <= 0.02, `La soglia p50 deve coincidere con la mediana nel ${row.year}`);
  }

  // Le sei fasce (metà meno ricca + decili dal sesto al decimo) coprono tutte le famiglie:
  // le loro quote di ricchezza devono sommare al totale.
  assert.deepEqual(
    data.groups.map(group => group.key),
    GROUPS.map(group => group.key)
  );
  for (const row of data.series) {
    const shares = data.groups
      .map(group => group.years.find(item => item.year === row.year)?.shareOfNetWealth)
      .filter((value): value is number => value != null);
    if (shares.length !== data.groups.length) continue;
    const sum = shares.reduce((total, value) => total + value, 0);
    assert.ok(Math.abs(sum - 100) <= 1.5, `Le quote delle fasce non sommano a 100 nel ${row.year}: ${sum}`);
  }
  const top = must(
    must(
      data.groups.find(group => group.key === "d10"),
      "groups d10"
    ).years.at(-1),
    "groups d10 years.at(-1)"
  );
  const bottom = must(
    must(
      data.groups.find(group => group.key === "b50"),
      "groups b50"
    ).years.at(-1),
    "groups b50 years.at(-1)"
  );
  assert.ok(top.perHousehold.netWealth > bottom.perHousehold.netWealth * 10, "il divario fra decimo decile e metà meno ricca deve restare evidente nei dati");
  const topDeposits = must(top.perHousehold.deposits, "depositi del decimo decile");
  const bottomDeposits = must(bottom.perHousehold.deposits, "depositi della metà meno ricca");
  assert.ok(topDeposits > bottomDeposits, "anche i depositi medi devono crescere con la fascia");
});

// /ricchezza sul modello A2 (consegna «Ricchezza»): la domanda del menu come h1, la risposta con la
// mediana già nell'HTML, poi cinque domande nell'ordine chiesto dai lettori alla cieca, con le ancore della consegna, senza
// commutatore degli euro, senza mazzo né «Altre domande» e senza la vecchia scheda «Dove ti collochi?».
void test("la pagina della ricchezza apre con la risposta e sei domande in ordine, già scritte nell'HTML", async () => {
  const data = await readWealthSnapshot();
  const prices = await readPrices();
  for (const [page, lang] of [
    ["../public/ricchezza.html", "it"],
    ["../public/en/ricchezza.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const t = lang === "it" ? translator({}) : translator(EN);
    const locale = lang === "it" ? "it-IT" : "en-GB";
    const texts = must(wealthTexts(t, locale, data, prices), "frasi della pagina");
    const heights = must(wealthHeights(data), "altezze della pagina");
    assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `${page}: un h1`);
    assert.match(
      html,
      lang === "it"
        ? /<h1 id="ricchezza-title">Quanto possiede una famiglia italiana\?<\/h1>/
        : /<h1 id="ricchezza-title">How much does an Italian household own\?<\/h1>/
    );
    for (const [name, text] of Object.entries(texts))
      assert.ok(html.includes(`data-lead="${name}">${escapeHtml(text)}<`), `${page}: data-lead="${name}" dice «${text}»`);
    for (const [name, height] of Object.entries(heights))
      assert.ok(html.includes(`data-lead-height="${name}" style="height:${height}"`), `${page}: ${name} ${height}`);
    // «Il dato parla da sé»: nessun richiamo e nessuna didascalia sotto un disegno, nessuna riga di barre.
    assert.doesNotMatch(html, /card-callout|card-caption|class="bar-row/, `${page}: niente richiami, didascalie o righe di barre`);
    for (const [name, width] of Object.entries(must(wealthWidths(data), "larghezze della pagina")))
      assert.ok(html.includes(`data-lead-width="${name}" style="width:${width}"`), `${page}: ${name} ${width}`);
    assert.equal((html.match(/<li class="rank-bar(?: is-answer)?"/g) ?? []).length, 7, `${page}: sette famiglie, una per soglia pubblicata`);
    assert.equal((html.match(/<li class="rank-bar is-answer"/g) ?? []).length, 1, `${page}: accesa solo quella di mezzo`);
    assert.equal((html.match(/class="rank-cell"/g) ?? []).length, 10, `${page}: una fila di dieci quadratini, nella ricerca`);
    const order = ["mediana", "concentrazione", "quota-2010", "storia", "casa", "soglie"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!order.includes(-1), `${page}: le ancore delle sei domande`);
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
      `${page}: le domande nell'ordine dei lettori`
    );
    for (const n of [1, 2, 3, 4, 5, 6]) assert.match(html, lang === "it" ? new RegExp(`Domanda ${n} di 6`) : new RegExp(`Question ${n} of 6`));
    assert.doesNotMatch(
      html,
      /id="value-mode-switch"|class="page-detail"|id="wealth-locator"|analysis-card-dark/,
      `${page}: niente commutatore, niente dettaglio, niente scheda scura`
    );
    assert.match(html, /DWA/, `${page}: la fonte nominata`);
    assert.match(html, lang === "it" ? /sperimentali/ : /experimental/, `${page}: DWA sperimentale, detto nei dettagli`);
    assert.match(
      html,
      lang === "it" ? /Sono stime della Banca d’Italia: possono essere riviste\./ : /These are Banca d’Italia estimates: they can be revised\./,
      `${page}: stime, detto nell'apertura`
    );
    assert.match(
      html,
      lang === "it"
        ? /Il 40% in mezzo[^<]*il portale la calcola come 100 meno le due quote pubblicate/
        : /The middle 40%[^<]*the portal computes it as 100 minus the two published shares/,
      `${page}: il complemento è un calcolo del portale`
    );
  }
});

// Consegna, acceptance.md «Ricchezza»: mediana e media con definizioni e la stessa mediana delle soglie
// (p50); quote che sommano 100; soglie p20…p90 senza percentile interpolato; i patrimoni 0, 178.262 e
// 800.000 euro.
void test("ricchezza: mediana e media con lo stesso valore delle soglie, quote che sommano 100", async () => {
  const data = await readWealthSnapshot();
  const row = must(latestMedianRow(data), "ultima mediana");
  const thresholds = must(latestThresholds(data), "ultime soglie");
  assert.equal(thresholds.year, row.year, "soglie e mediana dello stesso periodo");
  assert.equal(thresholds.p50, row.medianWealth, "p50 è la mediana pubblicata");
  const texts = must(wealthTexts(translator({}), "it-IT", data), "frasi");
  const median = must(texts["wealth-median-value"], "mediana");
  // La mediana sta una volta sola nella scheda: sulla riga della 50ª famiglia.
  assert.equal(texts["wealth-median-low"], undefined);
  assert.equal(texts["wealth-median-label"], undefined);
  assert.equal(`${numberFormat("it-IT").format(thresholds.p50)}\u00a0€`, median, "la soglia p50 e la mediana della prima domanda sono la stessa cifra");
  assert.match(must(texts["wealth-lead"], "frase"), new RegExp(median.replace("\u00a0€", "")), "la frase d'apertura dice la stessa mediana");
  // La media non è più nel disegno: resta nella tabella dei dettagli, con il rapporto sulla mediana.
  assert.equal(texts["wealth-median-note"], undefined, "nessuna nota sotto la risposta");
  const tables = must(wealthTables(translator({}), "it-IT", data), "tabelle");
  assert.deepEqual(tables.median.head, ["Periodo", "Mediana", "Media", "Media ÷ mediana"]);
  assert.equal(tables.median.rows[0]?.[2], numberFormat("it-IT").format(must(row.meanWealth, "media")), "la media nella tabella dei dettagli");
  const shares = must(latestConcentration(data), "quote");
  assert.equal(Math.round((shares.top10 + shares.bottom50 + shares.middle40) * 10) / 10, 100, "le tre quote sommano 100");
  assert.equal(shares.top10, data.series.at(-1)?.top10Share, "il 10% più ricco come pubblicato");
  for (const item of data.series) {
    const computed = concentrationOf(item);
    if (computed !== null) assert.ok(computed.middle40 > 0 && computed.middle40 < 100, `${item.year}: il 40% in mezzo`);
  }
  // Senza l'indice dei prezzi la quarta domanda dice i due capi della serie pubblicata, in euro dell'anno.
  const points = historySeries(data);
  const first = must(points[0], "primo anno");
  const last = must(points.at(-1), "ultimo anno");
  assert.equal(first.year, 2010);
  assert.match(must(texts["wealth-history-label"], "etichetta"), /^La famiglia di mezzo: dal 2010 al /);
  assert.equal(
    texts["wealth-history-value"],
    `Da ${numberFormat("it-IT", { maximumFractionDigits: 0 }).format(must(first.value, "mediana 2010") / 1000)} a ${numberFormat("it-IT", { maximumFractionDigits: 0 }).format(must(last.value, "ultima mediana") / 1000)}\u00a0mila\u00a0€`
  );
  assert.deepEqual(
    wealthPanel(data, null).nominal,
    points.map(point => point.value),
    "la linea disegna la serie pubblicata"
  );
  assert.equal(wealthPanel(data, null).real, null, "senza indice dei prezzi nessuna serie rivalutata");
});

// Lettura alla cieca del 22 dicembre 2026: la prima domanda mostra sette famiglie sulle soglie pubblicate,
// la terza la quota del 10% più ricco nel primo e nell'ultimo periodo.
void test("ricchezza: sette famiglie sulle soglie pubblicate e la quota del 10% più ricco dal 2010", async () => {
  const data = await readWealthSnapshot();
  const row = must(latestThresholds(data), "ultime soglie");
  const texts = must(wealthTexts(translator({}), "it-IT", data), "frasi");
  const widths = must(wealthWidths(data), "larghezze");
  const integer = numberFormat("it-IT");
  for (const key of ["p20", "p40", "p60", "p70", "p80", "p90"] as const) assert.equal(texts[`wealth-line-${key}-value`], `${integer.format(row[key])}\u00a0€`);
  assert.equal(widths["wealth-line-bar-7"], "100%", "la 90ª famiglia è la barra più lunga");
  assert.ok(Math.abs(Number.parseFloat(must(widths["wealth-line-bar-3"], "barra")) - (row.p50 / row.p90) * 100) < 0.1, "la 50ª in proporzione");
  const span = must(topShareSpan(data), "quote");
  assert.equal(span.first.year, 2010);
  assert.equal(span.first.top10, data.series[0]?.top10Share, "la quota pubblicata del primo anno");
  assert.equal(span.last.top10, data.series.at(-1)?.top10Share, "la quota pubblicata dell'ultimo periodo");
  const one = numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  assert.equal(texts["wealth-share-value"], `Da ${one.format(span.first.top10)} a ${one.format(span.last.top10)}\u00a0€`);
  assert.equal(topShareSpan({ ...data, series: data.series.slice(-1) }), null, "con un periodo solo non c'è confronto");
});

void test("ricchezza: con l'indice dei prezzi la linea e la risposta sono in euro dell'ultimo anno coperto", async () => {
  const data = await readWealthSnapshot();
  const prices = await readPrices();
  const line = historyLine(data, prices);
  const real = must(realHistory(data, prices), "serie rivalutata");
  assert.equal(line.at(-1)?.year, real.baseYear, "la linea si ferma all'ultimo anno con l'indice");
  const integer = numberFormat("it-IT", { maximumFractionDigits: 0 });
  const texts = must(wealthTexts(translator({}), "it-IT", data, prices), "frasi");
  assert.equal(
    texts["wealth-history-value"],
    `Da ${integer.format(must(line[0]?.value, "primo anno") / 1000)} a ${integer.format(must(line.at(-1)?.value, "ultimo anno") / 1000)}\u00a0mila\u00a0€`
  );
  assert.deepEqual(historyLine(data, null), historySeries(data), "senza indice la serie pubblicata");
});

void test("ricchezza: casa, conti e resto sommano 100 in ogni gruppo, dalle attività pubblicate", async () => {
  const data = await readWealthSnapshot();
  const year = must(latestMedianRow(data), "ultima mediana").year;
  for (const [tile, key] of [
    ["bottom", "b50"],
    ["top", "d10"]
  ] as const) {
    const parts = must(assetParts(data, tile, year), tile);
    const row = must(data.groups.find(group => group.key === key)?.years.find(item => item.year === year)?.perHousehold, key);
    assert.ok(Math.abs(parts.home - (must(row.housing, "case") / row.totalAssets) * 100) <= 0.051, `${key}: la casa`);
  }
  for (const tile of ["bottom", "middle", "top"] as const) {
    const parts = must(assetParts(data, tile, year), tile);
    assert.ok(Math.abs(parts.home + parts.deposits + parts.other - 100) < 0.001 && parts.other > 0, tile);
  }
  assert.equal(assetParts(data, "top", 1999), null, "un anno senza dati non ha parti");
});

void test("ricchezza: se manca la casa di un decimo la quinta scheda resta com'era e le altre si aggiornano", async () => {
  const data = await readWealthSnapshot();
  const year = must(latestMedianRow(data), "ultima mediana").year;
  const groups = data.groups.map(group =>
    group.key === "d9"
      ? { ...group, years: group.years.map(item => (item.year === year ? { ...item, perHousehold: { ...item.perHousehold, housing: null } } : item)) }
      : group
  );
  const texts = must(wealthTexts(translator({}), "it-IT", { ...data, groups }), "frasi");
  assert.ok(texts["wealth-lead"], "la frase d'apertura c'è");
  assert.equal(texts["wealth-home-value"], undefined);
  const widths = must(wealthWidths({ ...data, groups }), "larghezze");
  assert.ok(widths["wealth-share-last-fill"], "le barre della terza domanda ci sono");
  assert.equal(
    Object.keys(widths).some(name => name.startsWith("wealth-home-")),
    false,
    "nessuna barra a zero al posto di un dato che manca"
  );
});

void test("ricchezza: la ricerca dà l'intervallo ufficiale fra due soglie, mai un percentile interpolato", async () => {
  const data = await readWealthSnapshot();
  const row = must(latestThresholds(data), "ultime soglie");
  assert.deepEqual(placeWealth(row, 0), { kind: "below", upper: "p20" });
  assert.deepEqual(placeWealth(row, -15_000), { kind: "below", upper: "p20" }, "un patrimonio negativo sta sotto p20");
  assert.deepEqual(placeWealth(row, row.p50), { kind: "at", at: "p50" }, "la mediana è la soglia p50");
  assert.deepEqual(placeWealth(row, 800_000 > row.p90 ? 800_000 : row.p90 + 1), { kind: "above", lower: "p90" });
  assert.deepEqual(placeWealth(row, row.p20 + 1), { kind: "between", lower: "p20", upper: "p40" }, "fra p20 e p40 non c'è una soglia");
  assert.deepEqual(placeWealth(row, row.p50 + 1), { kind: "between", lower: "p50", upper: "p60" });
  assert.deepEqual(placeWealth(row, row.p90 - 1), { kind: "between", lower: "p80", upper: "p90" });
  const it = translator({});
  for (const value of [0, row.p50, 800_000, row.p40 + 1000]) {
    const result = must(placementText(it, "it-IT", data, value), `risultato per ${value}`);
    const text = [result.title, ...result.lines].join(" ");
    assert.doesNotMatch(text, /circa|stimat/i, `${value}: nessuna posizione stimata: ${text}`);
    assert.doesNotMatch(text, /\d+° percentile/, `${value}: nessun percentile interpolato`);
  }
  const between = must(placementText(it, "it-IT", data, row.p40 + 1000), "fra p40 e p50");
  assert.equal(between.title, "40 famiglie su 100 hanno meno. 50 hanno di più.");
  assert.equal(
    between.lines.join(" "),
    `In mezzo ce ne sono 10, con la tua: hanno da ${numberFormat("it-IT").format(row.p40)} a ${numberFormat("it-IT").format(row.p50)}\u00a0euro.`
  );
  assert.deepEqual(between.cells, [5, 5], "il quinto quadratino: le famiglie da 41 a 50");
  const wide = must(placementText(it, "it-IT", data, row.p20 + 1), "fra p20 e p40");
  assert.equal(wide.title, "20 famiglie su 100 hanno meno. 60 hanno di più.");
  assert.deepEqual(wide.cells, [3, 4], "fra p20 e p40 non c'è una soglia: due quadratini");
  // Sotto la fila, i tratti dicono le stesse famiglie del titolo e sommano 100.
  assert.deepEqual(
    wide.segments.map(segment => [segment.kind, segment.count]),
    [
      ["less", 20],
      ["band", 20],
      ["more", 60]
    ]
  );
  const exact = must(placementText(it, "it-IT", data, row.p50), "p50");
  assert.equal(exact.title, "50 famiglie su 100 hanno fino a questa cifra. Le altre 50 hanno di più.");
  assert.equal(exact.cells, null, "una soglia è il confine fra due gruppi: nessun quadratino");
  const below = must(placementText(it, "it-IT", data, 0), "zero");
  assert.equal(below.title, "80 famiglie su 100 hanno di più.");
  assert.match(below.lines.join(" "), /^La tua è fra le altre 20: hanno fino a /);
  assert.deepEqual(below.cells, [1, 2]);
  const above = must(placementText(it, "it-IT", data, 800_000 > row.p90 ? 800_000 : row.p90 + 1), "800.000");
  assert.equal(above.title, "90 famiglie su 100 hanno meno.");
  assert.match(above.lines.join(" "), /^La tua è fra le altre 10: hanno oltre /);
  assert.deepEqual(above.cells, [10, 10]);
  for (const result of [between, wide, exact, below, above])
    assert.equal(
      result.segments.reduce((sum, segment) => sum + segment.count, 0),
      100,
      result.title
    );
  assert.deepEqual(
    exact.segments.map(segment => segment.kind),
    ["less", "more"],
    "su una soglia nessun intervallo: solo chi ha fino a lì e chi ha di più"
  );
  const en = must(placementText(translator(EN), "en-GB", data, row.p40 + 1000), "en");
  assert.equal(en.title, "40 households out of 100 have less. 50 have more.");
  assert.doesNotMatch([en.title, ...en.lines].join(" "), /[—–]/);
});

// Solo la scelta del lettore va nell'indirizzo: l'anno di partenza no, e il patrimonio scritto mai.
void test("ricchezza: l'anno di partenza e il patrimonio scritto non vanno nell'indirizzo", async () => {
  const source = await readFile(new URL("../src/site/wealth-page.ts", import.meta.url), "utf8");
  assert.match(source, /if \(year === last\) url\.searchParams\.delete\(YEAR_PARAM\)/, "l'ultimo anno non si scrive");
  assert.doesNotMatch(source, /searchParams\.set\([^)]*input/, "il patrimonio scritto non va nell'indirizzo");
  assert.doesNotMatch(source, /localStorage|sessionStorage|fetch\(/, "il patrimonio scritto non si salva e non parte");
});

// Il vincolo è che il browser non carichi nulla da terzi: gli asset devono restare locali.
// Le citazioni invece devono poter puntare alla fonte reale (qui la Banca d'Italia), e il
// canonical punta per forza all'indirizzo pubblico del sito stesso.
void test("il client non carica asset da servizi esterni sulla pagina della ricchezza", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)[^>]*?(?:src|href)="([^"]+)"/g)].map(match => must(match[1], "gruppo src/href"));
  for (const value of loaded) {
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith(`${SITE_ORIGIN}/`);
    assert.ok(local, `asset non locale: ${value}`);
  }
});

void test("la pagina della ricchezza cita la Banca d'Italia, non solo BDAP", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  // Il JSON-LD (schema.org, le organizzazioni che producono i dati) non è una fonte citata nel testo.
  const externalUrls = (html.replace(/<script type="application\/ld\+json"[^>]*>[^<]*<\/script>/g, "").match(/https:\/\/[^\s"']+/g) ?? []).map(
    value => new URL(value).hostname
  );
  for (const hostname of externalUrls) {
    assert.match(
      hostname,
      new RegExp(`(^|\\.)(rgs\\.mef\\.gov\\.it|ec\\.europa\\.eu|bancaditalia\\.it|istat\\.it|${escapeRegExp(SITE_DOMAIN)})$`),
      `fonte non dichiarata: ${hostname}`
    );
  }
  assert.match(html, /class="site-header" data-source="bancaditalia"/);
  assert.match(html, /Banca d’Italia/, "la Banca d'Italia va nominata nel testo, non solo nei link");
});

void test("ricchezza: le tre pile dei 100 euro hanno le monete delle quote, con il 40% centrale derivato", async () => {
  const data = await readWealthSnapshot();
  const shares = must(latestConcentration(data), "quote");
  const heights = must(wealthHeights(data), "altezze");
  assert.equal(heights["wealth-pile-top"], `calc(${String(shares.top10)} * var(--coin))`);
  assert.equal(heights["wealth-pile-middle"], `calc(${String(Math.round(shares.middle40 * 100) / 100)} * var(--coin))`);
  assert.equal(heights["wealth-pile-bottom"], `calc(${String(shares.bottom50)} * var(--coin))`);
  const texts = must(wealthTexts(translator({}), "it-IT", data), "testi");
  assert.equal(texts["wealth-top-value"], `${numberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(shares.top10)}\u00a0€`);
  assert.equal(texts["wealth-pile-top-value"], texts["wealth-top-value"], "la risposta e la prima pila dicono la stessa cifra");
  assert.equal(texts["wealth-pile-top-name"], "Le 10 famiglie più ricche");
  assert.equal(texts["wealth-pile-bottom-name"], "Le 50 famiglie meno ricche");
  assert.equal(texts["wealth-top-note"], "ogni 100\u00a0euro di patrimonio.");
  // Le case sotto le pile sono scritte nell'HTML, righe da dieci, nello stesso verso della fila delle 100
  // famiglie: 5, 4 e 1 righe, dalle meno ricche alle più ricche.
  for (const page of ["../public/ricchezza.html", "../public/en/ricchezza.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const homes = [...html.matchAll(/<span class="coin-who is-homes" aria-hidden="true">((?:<i><\/i>)+)<\/span>/g)].map(
      match => (match[1] ?? "").length / "<i></i>".length
    );
    assert.deepEqual(homes, [5, 4, 1], page);
  }
});

void test("ricchezza: la tabella della quarta domanda affianca la serie pubblicata e quella tolti gli aumenti dei prezzi", async () => {
  const data = await readWealthSnapshot();
  const prices: unknown = JSON.parse(await readFile(new URL("../public/data/inflation.json", import.meta.url), "utf8"));
  assert.ok(isInflationSnapshot(prices));
  const tables = must(wealthTables(translator({}), "it-IT", data, prices), "tabelle");
  assert.deepEqual(tables.history.head, ["Periodo", "In euro di ogni anno", "Tolti gli aumenti dei prezzi (euro del 2025)"]);
  assert.equal(tables.history.rows.length, historySeries(data).length);
  // Il trimestre più recente non ha un indice annuo: la cella dice che manca, non zero.
  assert.equal(tables.history.rows[0]?.[2], "n.d.");
  const plain = must(wealthTables(translator({}), "it-IT", data), "tabelle senza indice");
  assert.deepEqual(plain.history.head, ["Periodo", "In euro di ogni anno"]);
});
