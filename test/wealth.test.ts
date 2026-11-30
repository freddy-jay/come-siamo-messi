import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  buildSnapshot,
  findWorkbookUrl,
  validateSnapshot,
  GROUPS,
  type WealthSnapshotCheck,
  type Workbook,
  type ThresholdCode
} from "../scripts/sync-wealth.ts";
import { isWealthSnapshot, type WealthSnapshot } from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { escapeHtml, numberFormat } from "../src/site/text.ts";
import {
  ASSET_KEYS,
  concentrationOf,
  historySeries,
  latestConcentration,
  latestMedianRow,
  latestMix,
  latestThresholds,
  perHousehold,
  placementText,
  placeWealth,
  wealthTables,
  wealthTexts,
  wealthClasses,
  wealthWidths
} from "../src/site/wealth-model.ts";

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
// mediana già nell'HTML, poi quattro domande in quest'ordine con le ancore della consegna, senza
// commutatore degli euro, senza mazzo né «Altre domande» e senza la vecchia scheda «Dove ti collochi?».
void test("la pagina della ricchezza apre con la risposta e cinque domande in ordine, già scritte nell'HTML", async () => {
  const data = await readWealthSnapshot();
  for (const [page, lang] of [
    ["../public/ricchezza.html", "it"],
    ["../public/en/ricchezza.html", "en"]
  ] as const) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const t = lang === "it" ? translator({}) : translator(EN);
    const locale = lang === "it" ? "it-IT" : "en-GB";
    const texts = must(wealthTexts(t, locale, data), "frasi della pagina");
    const widths = must(wealthWidths(data), "larghezze della pagina");
    assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `${page}: un h1`);
    assert.match(
      html,
      lang === "it"
        ? /<h1 id="ricchezza-title">Quanto possiede una famiglia italiana\?<\/h1>/
        : /<h1 id="ricchezza-title">How much does an Italian household own\?<\/h1>/
    );
    for (const [name, text] of Object.entries(texts))
      assert.ok(html.includes(`data-lead="${name}">${escapeHtml(text)}<`), `${page}: data-lead="${name}" dice «${text}»`);
    for (const [name, width] of Object.entries(widths))
      assert.ok(html.includes(`data-lead-width="${name}" style="width:${width}"`), `${page}: ${name} ${width}`);
    const order = ["mediana", "storia", "concentrazione", "composizione", "soglie"].map(id => html.indexOf(`id="${id}"`));
    assert.ok(!order.includes(-1), `${page}: le cinque ancore della pagina`);
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
      `${page}: le domande nell'ordine della consegna`
    );
    for (const n of [1, 2, 3, 4, 5]) assert.match(html, lang === "it" ? new RegExp(`Domanda ${n} di 5`) : new RegExp(`Question ${n} of 5`));
    assert.doesNotMatch(
      html,
      /id="value-mode-switch"|class="page-detail"|id="wealth-locator"|analysis-card-dark/,
      `${page}: niente commutatore, niente dettaglio, niente scheda scura`
    );
    assert.match(html, /DWA/, `${page}: la fonte nominata`);
    assert.match(html, lang === "it" ? /sperimentali/ : /experimental/, `${page}: DWA sperimentale, detto fuori dai dettagli`);
    assert.match(
      html,
      lang === "it" ? /40% in mezzo, calcolo del portale/ : /Middle 40%, portal calculation/,
      `${page}: il complemento è un calcolo del portale`
    );
  }
});

// La composizione (quarta domanda): le otto voci sommano il totale pubblicato delle attività, la media per
// famiglia calcolata dal portale coincide con quella che la fonte pubblica dove la pubblica, e le righe
// stanno una dopo l'altra sulla scala senza superarla.
void test("ricchezza: le otto voci compongono il totale delle attività e le medie coincidono con quelle pubblicate", async () => {
  const data = await readWealthSnapshot();
  const mix = must(latestMix(data), "ultima composizione");
  const row = must(
    data.series.find(item => item.year === mix.year),
    "riga della composizione"
  );
  const sum = ASSET_KEYS.reduce((total, key) => total + mix.assets[key], 0);
  assert.ok(Math.abs(sum - mix.totalAssets) <= 1, "le otto voci sommano il totale delle attività");
  assert.equal(perHousehold(mix, mix.assets.housing), row.perHousehold.housing, "abitazioni: la media calcolata è quella pubblicata");
  assert.equal(perHousehold(mix, mix.assets.deposits), row.perHousehold.deposits, "depositi: la media calcolata è quella pubblicata");
  assert.equal(perHousehold(mix, mix.netWealth), row.meanWealth, "patrimonio netto: la media calcolata è quella pubblicata");
  const widths = must(wealthWidths(data), "larghezze");
  const number = (name: string): number => Number.parseFloat(must(widths[name], name));
  let edge = 0;
  for (const key of ASSET_KEYS) {
    assert.ok(Math.abs(number(`wealth-mix-${key}-offset`) - edge) <= 0.11, `${key} parte dove finisce la voce prima`);
    edge = number(`wealth-mix-${key}-offset`) + number(`wealth-mix-${key}`);
  }
  assert.ok(Math.abs(edge - number("wealth-mix-total")) <= 0.11, "l'ultima voce finisce dove finisce il totale");
  assert.ok(number("wealth-mix-total") <= 100);
  const tables = must(wealthTables(translator({}), "it-IT", data), "tabelle");
  assert.equal(must(tables.mix, "tabella delle voci").rows.length, ASSET_KEYS.length + 5);
  assert.equal(must(tables.groups, "tabella dei gruppi").rows.length, data.groups.length);
  const partial = { ...data, series: data.series.map(item => ({ ...item, fundShares: null })) };
  assert.equal(latestMix(partial), null, "senza una voce non c'è composizione");
  assert.equal(wealthTexts(translator({}), "it-IT", partial)?.["wealth-mix-value"], undefined);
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
  assert.equal(texts["wealth-threshold-p50"], median, "la soglia p50 e la mediana della prima domanda dicono la stessa cifra");
  assert.match(must(texts["wealth-lead"], "frase"), new RegExp(median.replace("\u00a0€", "")), "la frase d'apertura dice la stessa mediana");
  assert.match(must(texts["wealth-median-note"], "nota"), /^La media è [\d.]+\u00a0euro: circa \d+,\d volte la mediana, calcolo del portale\.$/);
  const shares = must(latestConcentration(data), "quote");
  assert.equal(Math.round((shares.top10 + shares.bottom50 + shares.middle40) * 10) / 10, 100, "le tre quote sommano 100");
  assert.equal(shares.top10, data.series.at(-1)?.top10Share, "il 10% più ricco come pubblicato");
  for (const item of data.series) {
    const computed = concentrationOf(item);
    if (computed !== null) assert.ok(computed.middle40 > 0 && computed.middle40 < 100, `${item.year}: il 40% in mezzo`);
  }
  // La seconda domanda segue l'anno scelto: la differenza dal primo anno, in euro correnti.
  const points = historySeries(data);
  const first = must(points[0], "primo anno");
  assert.equal(first.year, 2010);
  const at2016 = must(wealthTexts(translator({}), "it-IT", data, 2016), "frasi al 2016");
  assert.match(must(at2016["wealth-history-label"], "etichetta"), /dal 2010 al 2016/);
  const value2016 = must(points.find(point => point.year === 2016)?.value, "mediana 2016");
  const first2010 = must(first.value, "mediana 2010");
  assert.equal(
    at2016["wealth-history-value"],
    `${value2016 - first2010 < 0 ? "\u2212" : "+"}${numberFormat("it-IT").format(Math.abs(value2016 - first2010))}\u00a0€`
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
  assert.match(must(placementText(it, "it-IT", data, row.p40 + 1000), "fra p40 e p50").lines.join(" "), /Fra il 40% e il 50% delle famiglie/);
  assert.match(must(placementText(it, "it-IT", data, row.p50), "p50").title, /Esattamente la soglia 50% delle famiglie/);
  assert.match(must(placementText(it, "it-IT", data, 0), "zero").title, /Sotto la soglia 20% delle famiglie/);
  assert.match(must(placementText(it, "it-IT", data, 800_000), "800.000").title, /Sopra la soglia 90% delle famiglie/);
});

// Nella pagina nuova solo la scelta del lettore va nell'indirizzo: l'anno di partenza no, e il patrimonio
// scritto mai.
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
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith("https://www.comesiamomessi.it/");
    assert.ok(local, `asset non locale: ${value}`);
  }
});

void test("la pagina della ricchezza cita la Banca d'Italia, non solo BDAP", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  const externalUrls = (html.match(/https:\/\/[^\s"']+/g) ?? []).map(value => new URL(value).hostname);
  for (const hostname of externalUrls) {
    assert.match(hostname, /(^|\.)(rgs\.mef\.gov\.it|ec\.europa\.eu|bancaditalia\.it|istat\.it|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
  }
  assert.match(html, /class="site-header" data-source="bancaditalia"/);
  assert.match(html, /Banca d’Italia/, "la Banca d'Italia va nominata nel testo, non solo nei link");
});

void test("ricchezza: totale e quote contigue, con il 40% centrale derivato", async () => {
  const data = await readWealthSnapshot();
  const widths = must(wealthWidths(data), "larghezze");
  assert.equal(widths["wealth-share-total"], "100%");
  assert.equal(widths["wealth-share-bottom-offset"], "92.7%");
  assert.equal(widths["wealth-share-middle-offset"], "60.4%");
  assert.equal(widths["wealth-share-top-offset"], "0%");
  assert.equal(widths["wealth-share-middle"], "32.3%");
  const texts = must(wealthTexts(translator({}), "it-IT", data), "testi");
  assert.match(must(texts["wealth-top-note"], "nota"), /100 meno le due quote pubblicate: calcolo del portale/);
});

void test("la media mancante è omessa dal grafico e spiegata nella nota, senza diventare zero", async () => {
  const data = await readWealthSnapshot();
  const last = must(latestMedianRow(data), "ultima mediana");
  const changed: WealthSnapshot = { ...data, series: data.series.map(row => (row.year === last.year ? { ...row, meanWealth: null } : row)) };
  const texts = must(wealthTexts(translator({}), "it-IT", changed), "testi");
  assert.equal(texts["wealth-median-mean"], "");
  assert.match(must(texts["wealth-median-note"], "nota"), /non è pubblicata/);
  assert.match(must(wealthClasses(changed)?.["wealth-median-mean-row"], "classe"), /is-missing-row/);
});
