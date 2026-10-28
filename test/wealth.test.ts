import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  AGE_CLASSES,
  buildAgeSurvey,
  buildSnapshot,
  findSurveyEditionUrl,
  findSurveyTablesUrl,
  findWorkbookUrl,
  validateAgeSurvey,
  validateSnapshot,
  GROUPS,
  type WealthSnapshotCheck,
  type Workbook,
  type ThresholdCode
} from "../scripts/sync-wealth.ts";
import { isWealthSnapshot, type WealthAgeSurvey, type WealthSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";

// La pagina della Banca d'Italia usa apici singoli e va a capo dentro l'href:
// il parser deve reggere il markup reale, non una versione ripulita.
const SAMPLE_HTML = [
  "<li><a href='/statistiche/tematiche/conti-patrimoniali/conti-distributivi/Conti-Distributivi-della-Ricchezza-2010q4-2024q4.xlsx",
  "' class='accordion-link'>Conti distributivi - 4° trimestre 2024</a></li>",
  "<li><a href='/statistiche/tematiche/conti-patrimoniali/conti-distributivi/Conti-Distributivi-della-Ricchezza-2010q4-2025q4.xlsx",
  "' class='accordion-link'>Conti distributivi - 4° trimestre 2025</a></li>"
].join("\n");

void test("findWorkbookUrl trova il file più recente sulla pagina ufficiale", () => {
  const url = findWorkbookUrl(SAMPLE_HTML);
  assert.match(url, /^https:\/\/www\.bancaditalia\.it\//);
  assert.match(url, /2010q4-2025q4\.xlsx$/, "deve scegliere il trimestre più recente, non il primo link della pagina");
});

// Le tavole dell'indagine sui bilanci delle famiglie come le scrive la Banca d'Italia: sezioni per
// caratteristica del capofamiglia, una riga «Età» in testa alla sua, spazi in coda ai nomi.
const AGE_ROWS = [
  ["fino a 34 anni", "7.2", "48005", ["20.1", "19.7", "14.9", "4.9", "7.3", "9.1", "9.4", "4.7", "5.8", "4.1"]],
  ["da 35 a 44 anni", "15.1", "114000", ["13.6", "15.6", "8.9", "11.9", "10.5", "12.2", "7.6", "7.5", "6.7", "5.6"]],
  ["da 45 a 54 anni", "20.8", "150000", ["10.9", "8.3", "11.4", "10.3", "10.1", "7.4", "9.1", "9", "12", "11.6"]],
  ["da 55 a 64 anni", "20.8", "190616", ["9.2", "5.7", "9.8", "7.7", "8.1", "11.1", "11.4", "11.8", "12.2", "13.2"]],
  ["oltre 64 anni", "36.2", "163115", ["6.6", "9.2", "8.8", "11.4", "11.4", "10.2", "10.8", "11.6", "10", "10.1"]]
] as const;
const BOUNDS = ["2200", "20000", "75000", "113800", "152051", "195000", "253400", "347348", "545150"] as const;
const DECILE_NAMES = [
  "dal 1 al 2 decile",
  "dal 2 al 3 decile",
  "dal 3 al 4 decile",
  "dal 4 al 5 decile",
  "dal 5 al 6 decile",
  "dal 6 al 7 decile",
  "dal 7 all'8 decile",
  "dall'8 al 9 decile"
] as const;
const BLANK = ["", "", "", "", "", "", "", "", "", "", ""] as const;

function surveyWorkbook(): Workbook {
  return new Map([
    ["Indice", [["Indagine sui bilanci delle famiglie italiane, Edizione 2022 (ultimo aggiornamento: ottobre 2025)"]]],
    [
      "tav.T1",
      [
        ["Tav.T1 - Distribuzione delle famiglie"],
        ["Modalità\u00a0", "Famiglie (*)", "Percettori"],
        ["Sesso", "", ""],
        ["maschi", "64.3", "52.6"],
        ["Età", "", ""],
        ...AGE_ROWS.map(([label, share]) => [`${label} `, share, "0"]),
        ["Titolo di studio", "", ""]
      ]
    ],
    [
      "tav.T15",
      [
        ["Tav.T15.1 - Quinti di famiglie rispetto alla ricchezza familiare netta"],
        ["fino al 1 quintile", "20000", "20"],
        ["Tav.T15.2 - Decimi di famiglie rispetto alla ricchezza familiare netta"],
        ["fino al 1 decile", must(BOUNDS[0], "primo limite"), "10"],
        ...DECILE_NAMES.map((name, index) => [name, must(BOUNDS[index + 1], "limite"), "10"]),
        ["oltre il 9 decile", "--", "9.9"]
      ]
    ],
    [
      "tav.T16",
      [
        ["Tav.T16 - Distribuzione delle famiglie rispetto alla ricchezza netta"],
        ["Modalità\u00a0 (*)", "Decimi di famiglie rispetto alla ricchezza netta (**)"],
        ["160", null, ...DECILE_NAMES, "oltre il 9 decile", null],
        ["Sesso", ...BLANK],
        ["Età", ...BLANK],
        ...AGE_ROWS.map(([label, , , shares]) => [label, ...shares, "100"]),
        ["Titolo di studio", ...BLANK]
      ]
    ],
    [
      "tav.T17",
      [
        ["Tav.T17 - Valori mediani della ricchezza familiare"],
        ["Modalità\u00a0 (*)", "Attività reali", "Immobili", "Attività finanziarie", "Totale attività", "Ricchezza netta (***)"],
        ["Età", "", "", "", "", ""],
        ...AGE_ROWS.map(([label, , median]) => [label, "1", "1", "1", "1", median]),
        ["Titolo di studio", "", "", "", "", ""],
        ["Totale", "150100", "140000", "10000", "168500", "152051"]
      ]
    ]
  ]);
}

const AGE_SURVEY: WealthAgeSurvey = buildAgeSurvey(surveyWorkbook(), {
  url: "https://www.bancaditalia.it/pubblicazioni/indagine-famiglie/bil-fam2022/index.html",
  fileUrl: "https://www.bancaditalia.it/pubblicazioni/indagine-famiglie/bil-fam2022/tavole_cross_section.xlsx",
  retrievedAt: "2026-10-28T00:00:00Z"
});

void test("buildAgeSurvey legge le tavole T1, T15.2, T16 e T17 dell'indagine sulle famiglie", () => {
  assert.equal(AGE_SURVEY.surveyYear, 2022);
  assert.equal(AGE_SURVEY.tablesUpdated, "2025-10");
  assert.equal(AGE_SURVEY.medianNetWealth, 152051);
  assert.deepEqual(AGE_SURVEY.decileUpperBounds, BOUNDS.map(Number));
  assert.deepEqual(
    AGE_SURVEY.groups.map(group => [group.key, group.householdShare, group.medianNetWealth]),
    [
      ["fino34", 7.2, 48005],
      ["35-44", 15.1, 114000],
      ["45-54", 20.8, 150000],
      ["55-64", 20.8, 190616],
      ["oltre64", 36.2, 163115]
    ]
  );
  assert.deepEqual(must(AGE_SURVEY.groups[0], "prima classe").decileShares, [20.1, 19.7, 14.9, 4.9, 7.3, 9.1, 9.4, 4.7, 5.8, 4.1]);
});

void test("buildAgeSurvey si ferma se la Banca cambia le classi d'età invece di spostare i numeri", () => {
  const sheets = surveyWorkbook();
  sheets.set(
    "tav.T16",
    must(sheets.get("tav.T16"), "tav.T16").map(row => (row[0] === "fino a 34 anni" ? ["fino a 30 anni", ...row.slice(1)] : row))
  );
  assert.throws(
    () => buildAgeSurvey(sheets, { url: "https://www.bancaditalia.it/", fileUrl: "https://www.bancaditalia.it/t.xlsx" }),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("fino a 34 anni")
  );
});

void test("validateAgeSurvey rifiuta decimi che non sommano a 100 e una mediana diversa dal quinto limite", () => {
  const groups = AGE_SURVEY.groups.map((group, index) => (index === 0 ? { ...group, decileShares: group.decileShares.map(share => share / 2) } : group));
  assert.throws(() => {
    validateAgeSurvey({ ...AGE_SURVEY, groups });
  }, SnapshotShapeError);
  assert.throws(() => {
    validateAgeSurvey({ ...AGE_SURVEY, medianNetWealth: 178262 });
  }, SnapshotShapeError);
});

void test("le pagine dell'indagine portano all'edizione più recente e al file delle tavole", () => {
  const index = [
    '<a href="/pubblicazioni/indagine-famiglie/bil-fam2020/index.html">2020</a>',
    '<a href="/pubblicazioni/indagine-famiglie/bil-fam2022/index.html">2022</a>',
    '<a href="/pubblicazioni/indagine-famiglie/bil-fam2016/index.html">2016</a>'
  ].join("\n");
  const edition = findSurveyEditionUrl(index);
  assert.equal(edition, "https://www.bancaditalia.it/pubblicazioni/indagine-famiglie/bil-fam2022/index.html");
  // Il collegamento vero va a capo prima della virgoletta di chiusura.
  const page = '<a href="/pubblicazioni/indagine-famiglie/bil-fam2022/tavole_cross_section.xlsx\n">Tavole 2022</a>';
  assert.equal(findSurveyTablesUrl(page, edition), "https://www.bancaditalia.it/pubblicazioni/indagine-famiglie/bil-fam2022/tavole_cross_section.xlsx");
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
    const snapshot = buildSnapshot(sheets, { fileUrl: "https://www.bancaditalia.it/test.xlsx", ageSurvey: AGE_SURVEY, retrievedAt: "2026-09-13T00:00:00Z" });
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

async function readWealthSnapshot(): Promise<WealthSnapshot> {
  const path = fileURLToPath(new URL("../public/data/wealth.json", import.meta.url));
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isWealthSnapshot(parsed)) throw new SnapshotShapeError(path, "Snapshot wealth.json non nella forma attesa");
  return parsed;
}

void test("lo snapshot locale porta la ricchezza per età dell'indagine sulle famiglie, dichiarata come fonte a sé", async () => {
  const { byAge, series } = await readWealthSnapshot();
  assert.match(new URL(byAge.url).hostname, /(^|\.)bancaditalia\.it$/);
  assert.match(new URL(byAge.fileUrl).hostname, /(^|\.)bancaditalia\.it$/);
  assert.ok(byAge.note.toLowerCase().includes("non proviene da bdap"));
  assert.ok(byAge.note.includes("campionaria"), "la nota dice che è un'indagine, non i conti distributivi");
  assert.ok(byAge.surveyYear >= 2022);
  assert.match(byAge.tablesUpdated, /^\d{4}-\d{2}$/);
  assert.deepEqual(
    byAge.groups.map(group => group.key),
    AGE_CLASSES.map(item => item.key)
  );
  validateAgeSurvey(byAge);
  // Le due mediane vengono da fonti diverse e non coincidono: la pagina deve dirlo, non sceglierne una in silenzio.
  const sameYear = series.find(row => row.year === byAge.surveyYear)?.medianWealth;
  assert.ok(typeof sameYear === "number" && sameYear !== byAge.medianNetWealth);
});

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

// La pagina apre con la domanda del menu e la risposta (la famiglia di mezzo, con la mediana spiegata
// fra parentesi) e l'unico «Come pubblicato / Rivalutato a oggi» sotto la frase (D38). Poi tre domande
// in vista, in quest'ordine: quanto possiede la famiglia di mezzo (la risposta della frase seguita nel
// tempo), dove ti collochi, quanto ne ha il 10% più ricco. Le altre cinque, com'è fatta per prima,
// stanno in «Altre domande sulla ricchezza», chiuso, in fondo alla pagina. Niente mazzo né ancore.
void test("la pagina della ricchezza apre con la risposta, tre domande in vista e le altre in un dettaglio", async () => {
  const visible = ["wealth-playground", "wealth-locator", "wealth-distribuzione"];
  const folded = ["wealth-composizione", "wealth-distanza", "wealth-scenario", "wealth-gradino", "wealth-conti"];
  for (const page of ["../public/ricchezza.html", "../public/en/ricchezza.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    assert.match(html, /id="ricchezza"/);
    // Come su /pensioni: la risposta in grassetto, poi la mediana spiegata fra parentesi.
    assert.match(
      html,
      /<p data-wealth-lead><b id="ricchezza-intro-answer"[^>]*>[^<]+<\/b> <span id="ricchezza-intro-context">[^<]*(?:mediano|median wealth) \([^)]+\)/,
      `${page}: la risposta in grassetto e la mediana spiegata fra parentesi`
    );
    assert.equal((html.match(/id="value-mode-switch"/g) ?? []).length, 1, `${page}: un solo interruttore degli euro, in testa alla pagina`);
    assert.match(html, /<div class="view-switch value-switch opener-switch" id="value-mode-switch"/, `${page}: l’interruttore sotto la frase d’apertura`);
    assert.doesNotMatch(html, /id="wealth-[a-z]+-euro"/, `${page}: nessun interruttore degli euro dentro le schede`);
    assert.doesNotMatch(html, /id="wealth-deck"|role="tablist"|class="section-links"/, `${page}: niente mazzo né ancore sotto la prima scheda`);
    for (const id of ["wealth-amount", "wealth-placement", "wealth-median"])
      assert.match(html, new RegExp(`id="${id}"`), `${page}: la card «Dove ti collochi?» ha #${id}`);
    for (const id of [...visible.filter(id => id !== "wealth-locator"), ...folded]) {
      assert.match(
        html,
        new RegExp(`<article class="analysis-playground playground-split playground-light" id="${id}"`),
        `${page}: #${id} è una scheda leggera`
      );
      for (const part of ["title", "stage", "readout", "controls", "boundary", "source", "details", "method"])
        assert.match(html, new RegExp(`id="${id}-${part}"`), `${page}: #${id}-${part}`);
    }
    // Le due schede in vista hanno la risposta già nell'HTML (D33).
    for (const name of ["wealth-median-card", "wealth-top-card"])
      assert.match(html, new RegExp(`data-lead="${name}-value">[^<]*\\d`), `${page}: la risposta di ${name} già nell'HTML`);
    assert.equal((html.match(/<details class="page-detail"/g) ?? []).length, 1, `${page}: le altre domande stanno in un dettaglio solo`);
    const detailsStart = html.indexOf('<details class="page-detail" id="wealth-more">');
    const detailsEnd = html.indexOf('<p class="next-chapter">', detailsStart);
    assert.ok(detailsStart > 0 && detailsEnd > detailsStart, `${page}: il dettaglio #wealth-more`);
    assert.match(
      html.slice(detailsStart),
      /^<details class="page-detail" id="wealth-more">\s*<summary>(?:Altre domande sulla ricchezza|More questions about wealth)/,
      `${page}: il dettaglio dice di che cosa sono le domande`
    );
    const order = ["data-wealth-lead", ...visible.map(id => `id="${id}"`)].map(marker => html.indexOf(marker));
    assert.ok(!order.includes(-1), `${page}: ${JSON.stringify(order)}`);
    assert.deepEqual(
      order,
      [...order].sort((left, right) => left - right),
      `${page}: risposta, la famiglia di mezzo, dove ti collochi, il 10% più ricco`
    );
    assert.ok(Math.max(...order) < detailsStart, `${page}: le tre domande in vista stanno prima del dettaglio`);
    assert.equal((html.slice(0, detailsStart).match(/<article\b/g) ?? []).length, 3, `${page}: tre domande in vista, non di più`);
    for (const id of folded) {
      const at = html.indexOf(`id="${id}"`);
      assert.ok(at > detailsStart && at < detailsEnd, `${page}: #${id} sta nel dettaglio delle altre domande`);
    }
    const foldedOrder = folded.map(id => html.indexOf(`id="${id}"`));
    assert.deepEqual(
      foldedOrder,
      [...foldedOrder].sort((left, right) => left - right),
      `${page}: nel dettaglio viene prima com’è fatta`
    );
  }
});

// Il vincolo è che il browser non carichi nulla da terzi: gli asset devono restare locali.
// Le citazioni invece devono poter puntare alla fonte reale (qui la Banca d'Italia), e il
// canonical punta per forza all'indirizzo pubblico del sito stesso.
void test("il client non carica asset da servizi esterni sulla pagina della ricchezza", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)[^>]*?(?:src|href)="([^"]+)"/g)].map(match => must(match[1], "gruppo src/href"));
  for (const value of loaded) {
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith("https://www.comesiamomessi.it/");
    assert.ok(local, `asset non locale: ${value}`);
  }
});

void test("la pagina della ricchezza cita la Banca d'Italia, non solo BDAP", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  const externalUrls = (html.match(/https:\/\/[^\s"']+/g) ?? []).map(value => new URL(value).hostname);
  for (const hostname of externalUrls) {
    assert.match(hostname, /(^|\.)(rgs\.mef\.gov\.it|ec\.europa\.eu|bancaditalia\.it|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
  }
  assert.match(html, /class="site-header" data-source="bancaditalia"/);
  assert.match(html, /Banca d’Italia/, "la Banca d'Italia va nominata nel testo, non solo nei link");
});

// Nella scelta di una scena (e quindi nell'URL, e nel link dell'altra lingua) stanno solo le scelte
// del lettore. E nessuna scheda si prende l'URL perché la si ridisegna: onSelectYear arriva anche
// al solo passaggio del puntatore sul grafico.
void test("le scene della ricchezza non scrivono i valori di partenza nella scelta, e ridisegnare non sposta l'URL", async () => {
  const source = await readFile(new URL("../src/site/app/wealth.ts", import.meta.url), "utf8");
  const calls = [...source.matchAll(/wealthSelection\(ctx, "[a-z]+"([^)]*)\)/g)];
  assert.equal(calls.length, 7, "una chiamata per scena");
  for (const call of calls) assert.equal(call[1], "", `${call[0]}: i valori di partenza si leggono con un ripiego, non si scrivono nella scelta`);
  assert.doesNotMatch(source, /\.\.\.defaults/, "nessuna scelta nasce dai valori di partenza");
  assert.doesNotMatch(source, /ctx\.state\.wealthSceneId\s*=/, "la scheda che racconta l'URL la decidono tocco, fuoco e comandi, non il ridisegno");
});
