import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { findWorkbookUrl, validateSnapshot, GROUPS } from "../scripts/sync-wealth.ts";

// La pagina della Banca d'Italia usa apici singoli e va a capo dentro l'href:
// il parser deve reggere il markup reale, non una versione ripulita.
const SAMPLE_HTML = [
  "<li><a href='/statistiche/tematiche/conti-patrimoniali/conti-distributivi/Conti-Distributivi-della-Ricchezza-2010q4-2024q4.xlsx",
  "' class='accordion-link'>Conti distributivi - 4° trimestre 2024</a></li>",
  "<li><a href='/statistiche/tematiche/conti-patrimoniali/conti-distributivi/Conti-Distributivi-della-Ricchezza-2010q4-2025q4.xlsx",
  "' class='accordion-link'>Conti distributivi - 4° trimestre 2025</a></li>"
].join("\n");

test("findWorkbookUrl trova il file più recente sulla pagina ufficiale", () => {
  const url = findWorkbookUrl(SAMPLE_HTML);
  assert.match(url, /^https:\/\/www\.bancaditalia\.it\//);
  assert.match(url, /2010q4-2025q4\.xlsx$/, "deve scegliere il trimestre più recente, non il primo link della pagina");
});

test("validateSnapshot rifiuta identità contabili violate e soglie non crescenti", () => {
  const good = {
    series: [{ year: 2024, netWealth: 100, totalAssets: 110, totalLiabilities: 10, medianWealth: 50 }],
    thresholds: [{ year: 2024, p20: 5, p40: 30, p50: 50, p60: 60, p70: 70, p80: 80, p90: 90 }],
    groups: []
  };
  assert.doesNotThrow(() => validateSnapshot(good));
  const brokenIdentity = { ...good, series: [{ ...good.series[0], totalAssets: 200 }] };
  assert.throws(() => validateSnapshot(brokenIdentity), /Identità/);
  const brokenThresholds = { ...good, thresholds: [{ ...good.thresholds[0], p60: 40 }] };
  assert.throws(() => validateSnapshot(brokenThresholds), /Soglie/);
});

test("lo snapshot locale è coerente e dichiarato come fonte esterna a BDAP", async () => {
  const data = JSON.parse(await readFile(new URL("../public/data/wealth.json", import.meta.url), "utf8"));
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
    assert.ok(row.netWealth > 5e12 && row.netWealth < 30e12, `Ricchezza netta fuori scala nel ${row.year}: ${row.netWealth}`);
    assert.ok(
      Math.abs(row.totalAssets - row.totalLiabilities - row.netWealth) <= row.netWealth * 0.005,
      `Identità attività−passività≠netto violata nel ${row.year}`
    );
    assert.ok(row.deposits > 5e11 && row.deposits < 5e12, `Depositi fuori scala nel ${row.year}: ${row.deposits}`);
    assert.ok(row.housing > row.netWealth * 0.3, `Le case dovrebbero essere la voce più grande, nel ${row.year} non tornano`);
    assert.ok(row.medianWealth > 0 && row.medianWealth < row.perHousehold.netWealth, `La mediana deve stare sotto la media nel ${row.year}`);
    assert.ok(row.households > 20e6 && row.households < 32e6, `Numero di famiglie implausibile nel ${row.year}: ${row.households}`);
  }

  // Le soglie devono crescere col percentile e la soglia della metà (p50) è la mediana.
  const percentiles = [20, 40, 50, 60, 70, 80, 90];
  assert.ok(data.thresholds.length >= 10);
  for (const row of data.thresholds) {
    for (let i = 1; i < percentiles.length; i += 1) {
      assert.ok(row[`p${percentiles[i]}`] > row[`p${percentiles[i - 1]}`], `Soglie non crescenti nel ${row.year}`);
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
    const shares = data.groups.map(group => group.years.find(item => item.year === row.year)?.shareOfNetWealth).filter(value => value != null);
    if (shares.length !== data.groups.length) continue;
    const sum = shares.reduce((total, value) => total + value, 0);
    assert.ok(Math.abs(sum - 100) <= 1.5, `Le quote delle fasce non sommano a 100 nel ${row.year}: ${sum}`);
  }
  const top = data.groups.find(group => group.key === "d10").years.at(-1);
  const bottom = data.groups.find(group => group.key === "b50").years.at(-1);
  assert.ok(top.perHousehold.netWealth > bottom.perHousehold.netWealth * 10, "il divario fra decimo decile e metà meno ricca deve restare evidente nei dati");
  assert.ok(top.perHousehold.deposits > bottom.perHousehold.deposits, "anche i depositi medi devono crescere con la fascia");
});

test("la pagina della ricchezza espone la card di collocamento, il mazzo e il pannello interattivo", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  assert.match(html, /id="ricchezza"/);
  assert.match(html, /id="value-mode-switch"/);
  assert.match(html, /id="wealth-amount"/, "la card «Dove ti collochi?» deve avere il campo per il patrimonio");
  assert.match(html, /id="wealth-placement"/);
  assert.match(html, /id="wealth-median"/);
  assert.match(html, /id="wealth-deck"/);
  assert.match(html, /id="wealth-playground"/);
  assert.match(html, /id="wealth-playground-stage"/);
  assert.match(html, /id="wealth-playground-readout"/);
  assert.match(html, /id="wealth-playground-source"/);
});

// Il vincolo è che il browser non carichi nulla da terzi: gli asset devono restare locali.
// Le citazioni invece devono poter puntare alla fonte reale (qui la Banca d'Italia), e il
// canonical punta per forza all'indirizzo pubblico del sito stesso.
test("il client non carica asset da servizi esterni sulla pagina della ricchezza", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  const loaded = [...html.matchAll(/<(?:link|script|img|iframe)[^>]*?(?:src|href)="([^"]+)"/g)].map(match => match[1]);
  for (const value of loaded) {
    const local = value.startsWith("/") || value.startsWith("data:") || value.startsWith("https://www.comesiamomessi.it/");
    assert.ok(local, `asset non locale: ${value}`);
  }
});

test("la pagina della ricchezza cita la Banca d'Italia, non solo BDAP", async () => {
  const html = await readFile(new URL("../public/ricchezza.html", import.meta.url), "utf8");
  const externalUrls = (html.match(/https:\/\/[^\s"']+/g) ?? []).map(value => new URL(value).hostname);
  for (const hostname of externalUrls) {
    assert.match(hostname, /(^|\.)(rgs\.mef\.gov\.it|ec\.europa\.eu|bancaditalia\.it|comesiamomessi\.it)$/, `fonte non dichiarata: ${hostname}`);
  }
  assert.match(html, /class="site-header" data-source="bancaditalia"/);
  assert.match(html, /Banca d’Italia/, "la Banca d'Italia va nominata nel testo, non solo nei link");
});
