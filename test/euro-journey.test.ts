import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  CASES,
  EXCISE_RANGE,
  JRC_FIRST_YEAR,
  LAWS,
  RATES,
  SOURCE_DATASETS,
  buildCase,
  buildCountries,
  buildFuel,
  buildSpending,
  excelDate,
  excisePlausible,
  findHistoryFileUrl,
  impliedExcise,
  officialEnergyUrl,
  officialLegalUrl,
  plausibleWeeks,
  queryUrl,
  readFuelWeeks,
  readSdmxTable,
  validateSnapshot
} from "../scripts/sync-euro-journey.ts";
import {
  BASKET_IDS,
  DEFAULT_PICK,
  JOURNEY_PICKS,
  OUTFLOW_IDS,
  PAGE_CASE,
  TABLE_CASE_IDS,
  USE_IDS,
  averageRateInYear,
  basketComparison,
  basketTaxShare,
  countryShares,
  earningsFor,
  findCase,
  journey,
  journeyFor,
  journeyTables,
  journeyTexts,
  journeyClasses,
  journeyHeights,
  journeyWidths,
  litreBreakdown,
  litreIn,
  litreSentence,
  outflowAmounts,
  outflowTone,
  rateOn,
  roundedJourney,
  taxShareInYear,
  useAmount
} from "../src/site/euro-journey-model.ts";
import { waterfallRows } from "../src/site/answer-bars.ts";
import { EN } from "../src/site/i18n/en.ts";
import { COUNTRIES } from "../src/site/europe-model.ts";
import { must } from "../src/site/errors.ts";
import { translator } from "../src/site/leads.ts";
import { OfficialHostError, SnapshotShapeError } from "../scripts/errors.ts";
import { isEuroJourneySnapshot, type EuroJourneyCaseId, type EuroJourneyFuelWeek, type EuroJourneySnapshot } from "../src/site/types.ts";

const SNAPSHOT_PATH = fileURLToPath(new URL("../public/data/euro-journey.json", import.meta.url));

async function snapshot(): Promise<EuroJourneySnapshot> {
  const parsed: unknown = JSON.parse(await readFile(SNAPSHOT_PATH, "utf8"));
  if (!isEuroJourneySnapshot(parsed)) throw new SnapshotShapeError(SNAPSHOT_PATH, "Snapshot euro-journey.json non nella forma attesa");
  return parsed;
}

// Il cuneo pubblicato che coincide con quello ricalcolato dal caso al 67%: è la verifica che la
// sincronizzazione fa con earn_nt_taxwedge, qui ricostruita dallo snapshot per i test di rifiuto.
function wedgeOf(data: EuroJourneySnapshot): Map<number, number> {
  const low = must(
    data.cases.find(item => item.id === "low"),
    "caso al 67%"
  );
  return new Map(
    low.years.map((row): [number, number] => [row.year, ((row.labourCost - row.gross + row.employeeContributions + row.incomeTax) / row.labourCost) * 100])
  );
}

void test("solo Eurostat e il sito della DG Energia della Commissione sono accettati come fonti", () => {
  for (const spec of SOURCE_DATASETS) {
    const url = new URL(queryUrl(spec));
    assert.equal(url.hostname, "ec.europa.eu");
    assert.ok(url.pathname.startsWith("/eurostat/api/dissemination/sdmx/2.1/data/"), spec.code);
  }
  assert.equal(officialEnergyUrl("https://energy.ec.europa.eu/document/download/x_en?filename=a.xlsx").hostname, "energy.ec.europa.eu");
  for (const bad of [
    "http://energy.ec.europa.eu/x.xlsx",
    "https://ec.europa.eu/energy/x.xlsx",
    "https://evil.energy.ec.europa.eu/x.xlsx",
    "https://energy.ec.europa.eu.example.org/x.xlsx",
    "https://user:pass@energy.ec.europa.eu/x.xlsx",
    "https://energy.ec.europa.eu:8443/x.xlsx"
  ]) {
    assert.throws(() => officialEnergyUrl(bad), OfficialHostError, bad);
  }
});

void test("il file storico del Bollettino si ricava dalla pagina ufficiale e resta sull'host della Commissione", () => {
  const html =
    '<a href="/document/download/aa_en?filename=Weekly%20prices.xlsx">x</a><a href="/document/download/906e_en?filename=Weekly_Oil_Bulletin_Prices_History_maticni_4web.xlsx">storia</a>';
  assert.equal(
    findHistoryFileUrl(html).href,
    "https://energy.ec.europa.eu/document/download/906e_en?filename=Weekly_Oil_Bulletin_Prices_History_maticni_4web.xlsx"
  );
  assert.throws(() => findHistoryFileUrl('<a href="https://example.org/Prices_History.xlsx">x</a>'), OfficialHostError);
  assert.throws(() => findHistoryFileUrl("<p>niente</p>"), /Nessun file storico/);
});

void test("le date del Bollettino sono numeri seriali di Excel", () => {
  assert.equal(excelDate("46286"), "2026-09-21");
  assert.equal(excelDate("38355"), "2005-01-03");
  assert.equal(excelDate("Date"), null);
  assert.equal(excelDate(""), null);
});

const EARNINGS_HEADER = "DATAFLOW,LAST UPDATE,freq,currency,estruct,ecase,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
const earningsLine = (item: string, year: number, value: number | "", flag = ""): string =>
  `ESTAT:EARN_NT_NET(1.0),04/09/26 23:00:00,A,EUR,${item},P1_NCH_AW100,IT,${year},${value},${flag},`;

void test("readSdmxTable legge le colonne per nome e si ferma su una riga di lunghezza diversa", () => {
  const rows = readSdmxTable([EARNINGS_HEADER, earningsLine("NET", 2025, 27787.67)].join("\n"));
  assert.equal(rows.length, 1);
  assert.equal(must(rows[0], "riga").get("estruct"), "NET");
  assert.throws(() => readSdmxTable([EARNINGS_HEADER, "ESTAT:EARN_NT_NET(1.0),04/09/26 23:00:00,A,EUR"].join("\n")), /campi/);
  assert.throws(() => readSdmxTable(EARNINGS_HEADER), /vuoto/);
});

void test("buildCase tiene gli anni con tutte e sei le voci e porta il segno di interruzione di serie", () => {
  const items = { TOTAL: 51368.55, GRS: 38892, SOC: 3690.85, TAX: 8607.79, FAM: 0, NET: 26593.36 } as const;
  const lines = [
    EARNINGS_HEADER,
    ...Object.entries(items).map(([item, value]) => earningsLine(item, 2024, value, item === "NET" ? "b" : "")),
    // Il 2025 ha una voce vuota: resta fuori invece di comparire con uno zero inventato.
    ...Object.entries(items).map(([item, value]) => earningsLine(item, 2025, item === "TAX" ? "" : value))
  ];
  const built = buildCase(readSdmxTable(lines.join("\n")), must(CASES[1], "caso medio"));
  assert.equal(built.id, "average");
  assert.deepEqual(
    built.years.map(row => [row.year, row.labourCost, row.net, row.flag]),
    [[2024, 51368.55, 26593.36, "b"]]
  );
});

void test("readFuelWeeks legge la sola benzina, e plausibleWeeks scarta le settimane che non sono prezzi veri", () => {
  // 41365 è il 1° aprile 2013: nel file vero la benzina vale 193 in tutti e due i fogli. 41379 è
  // una settimana inventata con un'accisa implicita di 1,35 euro al litro, fuori dalla fascia.
  const sheet = (column: string, rows: readonly (readonly [string, string])[]): string[][] => [
    ["Prices in force on", column],
    ...rows.map(([date, value]) => [date, value])
  ];
  const workbook = new Map([
    [
      "Prices with taxes",
      sheet("IT_price_with_tax_euro95", [
        ["41358", "1780.4"],
        ["41365", "193"],
        ["41372", "1771"],
        ["41379", "2500"]
      ])
    ],
    [
      "Prices wo taxes",
      sheet("IT_price_wo_tax_euro95", [
        ["41358", "743"],
        ["41365", "193"],
        ["41372", "735.3"],
        ["41379", "700"]
      ])
    ]
  ]);
  const weeks = readFuelWeeks(workbook);
  assert.deepEqual(
    weeks.map(week => week.date),
    ["2013-03-25", "2013-04-01", "2013-04-08", "2013-04-15"]
  );
  const { kept, dropped } = plausibleWeeks(weeks);
  assert.deepEqual(kept, [
    { date: "2013-03-25", petrol: { withTaxes: 1.7804, withoutTaxes: 0.743 } },
    { date: "2013-04-08", petrol: { withTaxes: 1.771, withoutTaxes: 0.7353 } }
  ]);
  assert.deepEqual(
    dropped.map(week => week.date),
    ["2013-04-01", "2013-04-15"]
  );
  // Con l'IVA al 21% del 2013 l'accisa implicita della prima settimana è 1,7804 / 1,21 − 0,743.
  assert.ok(Math.abs(impliedExcise({ withTaxes: 1.7804, withoutTaxes: 0.743 }, "2013-03-25") - (1.7804 / 1.21 - 0.743)) < 1e-12);
  assert.equal(excisePlausible(EXCISE_RANGE.min), true);
  assert.equal(excisePlausible(EXCISE_RANGE.max + 0.001), false);
  // L'ultima settimana passa la stessa prova: se è sbagliata, l'ultima diventa quella prima.
  assert.equal(buildFuel(plausibleWeeks(weeks).kept).latest.date, "2013-04-08");
  assert.throws(() => readFuelWeeks(new Map([["Prices with taxes", sheet("IT_price_with_tax_euro95", [])]])), /Fogli dei prezzi mancanti/);
});

void test("buildFuel fa le medie dei soli anni conclusi e tiene a parte l'ultima settimana", () => {
  const week = (date: string, petrol: number): EuroJourneyFuelWeek => ({ date, petrol: { withTaxes: petrol, withoutTaxes: petrol / 2 } });
  const fuel = buildFuel([week("2024-12-23", 1.8), week("2024-12-30", 1.6), week("2025-01-06", 2)]);
  assert.deepEqual(
    fuel.years.map(row => [row.year, row.weeks, row.petrol.withTaxes]),
    [[2024, 2, 1.7]]
  );
  assert.equal(fuel.latest.date, "2025-01-06");
});

void test("lo snapshot locale è coerente, dichiarato e verificato sul cuneo fiscale pubblicato", async () => {
  const data = await snapshot();
  assert.doesNotThrow(() => {
    validateSnapshot(data, wedgeOf(data));
  });
  assert.equal(data.coverage.startYear, 2002);
  assert.ok(data.coverage.latestYear >= 2025, `ultimo anno ${data.coverage.latestYear}`);
  assert.deepEqual(data.coverage.breakYears, [JRC_FIRST_YEAR], "dal 2024 le stime sono del JRC: l'interruzione di serie va dichiarata");
  assert.deepEqual(
    data.cases.map(item => item.id),
    ["low", "average", "high", "family"]
  );
  assert.equal(data.source.label, "Eurostat · Commissione europea");
  assert.equal(new URL(data.source.oilBulletin.fileUrl).hostname, "energy.ec.europa.eu");
  assert.deepEqual(
    data.source.datasets.map(item => item.code),
    SOURCE_DATASETS.map(spec => spec.code)
  );
  assert.equal(data.fuel.years[0]?.year, 2005);
  assert.ok(data.fuel.latest.date > `${String(data.fuel.years.at(-1)?.year ?? 0)}-12-31`, "l'ultima settimana cade dopo l'ultimo anno concluso");
  assert.deepEqual(data.rates, RATES, "le aliquote dello snapshot sono quelle curate nello script");
});

void test("validateSnapshot rifiuta un cuneo che non torna, anni mancanti e un netto incoerente", async () => {
  const data = await snapshot();
  const wedge = wedgeOf(data);
  const shifted = new Map([...wedge].map(([year, value]): [number, number] => [year, year === 2010 ? value + 0.5 : value]));
  assert.throws(() => {
    validateSnapshot(data, shifted);
  }, /Cuneo ricalcolato/);
  const [first, ...rest] = data.cases;
  const holed = { ...data, cases: [{ ...must(first, "primo caso"), years: must(first, "primo caso").years.filter(row => row.year !== 2010) }, ...rest] };
  assert.throws(() => {
    validateSnapshot(holed, wedge);
  }, /Anni incompleti/);
  const inflated = {
    ...data,
    cases: data.cases.map(item => ({ ...item, years: item.years.map(row => (row.year === 2015 ? { ...row, net: row.net + row.labourCost * 0.1 } : row)) }))
  };
  assert.throws(() => {
    validateSnapshot(inflated, wedge);
  }, /Netto incoerente/);
  const noFuel = { ...data, fuel: { ...data.fuel, years: data.fuel.years.slice(1) } };
  assert.throws(() => {
    validateSnapshot(noFuel, wedge);
  }, /benzina/);
  // Un'accisa implicita fuori dalla fascia ferma la validazione, nelle medie dell'anno e
  // nell'ultima settimana.
  const [firstFuel, ...otherFuel] = data.fuel.years;
  const oddYear = {
    ...data,
    fuel: { ...data.fuel, years: [{ ...must(firstFuel, "primo anno"), petrol: { withTaxes: 2.5, withoutTaxes: 0.7 } }, ...otherFuel] }
  };
  assert.throws(() => {
    validateSnapshot(oddYear, wedge);
  }, /Prezzi della benzina non validi/);
  const oddWeek = { ...data, fuel: { ...data.fuel, latest: { ...data.fuel.latest, petrol: { withTaxes: 2.5, withoutTaxes: 0.7 } } } };
  assert.throws(() => {
    validateSnapshot(oddWeek, wedge);
  }, /Ultima settimana non valida/);
});

// Le interruzioni di serie: tutte, in ordine, e fra queste il passaggio al Centro comune di ricerca.
// Un anno che manca non diventa un anno inventato: la validazione si ferma.
void test("validateSnapshot tiene tutte le interruzioni di serie e si ferma se ne manca una", async () => {
  const data = await snapshot();
  const wedge = wedgeOf(data);
  const withCoverage = (breakYears: readonly number[]): EuroJourneySnapshot => ({ ...data, coverage: { ...data.coverage, breakYears } });
  assert.throws(() => {
    validateSnapshot(withCoverage([]), wedge);
  }, /Manca l'interruzione di serie del 2024/);
  assert.throws(() => {
    validateSnapshot(withCoverage([2024, 2010]), wedge);
  }, /Interruzioni di serie non valide/);
  // Un anno segnato "b" in un caso deve stare nell'elenco.
  const flagged = {
    ...data,
    cases: data.cases.map(item => ({ ...item, years: item.years.map(row => (row.year === 2010 ? { ...row, flag: "b" } : row)) }))
  };
  assert.throws(() => {
    validateSnapshot(flagged, wedge);
  }, /Interruzione di serie del 2010/);
  assert.doesNotThrow(() => {
    validateSnapshot({ ...flagged, coverage: { ...flagged.coverage, breakYears: [2010, 2024] } }, wedge);
  });
});

// Ogni aliquota e ogni regola portano al testo ufficiale: Normattiva nella versione in vigore alla
// fine del 2025 (la vista di oggi dà alcuni articoli come abrogati dal 2027) o EUR-Lex.
void test("le norme dello snapshot portano al testo ufficiale, e un indirizzo su un altro sito si ferma", async () => {
  const data = await snapshot();
  assert.deepEqual(data.source.laws, LAWS, "le regole dello snapshot sono quelle curate nello script");
  const entries = [...Object.values(RATES).flat(), ...LAWS];
  assert.ok(entries.length >= 13);
  for (const entry of entries) {
    const url = officialLegalUrl(entry.url);
    assert.ok(entry.reference.length > 10, entry.reference);
    if (url.hostname === "www.normattiva.it") assert.ok(url.href.endsWith("!vig=2025-12-31"), entry.url);
  }
  for (const bad of [
    "http://www.normattiva.it/uri-res/N2Ls?x",
    "https://www.brocardi.it/dpr-633-1972/art16.html",
    "https://normattiva.it.example.org/x",
    "https://www.normattiva.it:8443/x"
  ]) {
    assert.throws(() => officialLegalUrl(bad), OfficialHostError, bad);
  }
  const wedge = wedgeOf(data);
  const elsewhere = {
    ...data,
    rates: { ...data.rates, vatStandard: data.rates.vatStandard.map(entry => ({ ...entry, url: "https://www.brocardi.it/iva.html" })) }
  };
  assert.throws(() => {
    validateSnapshot(elsewhere, wedge);
  }, OfficialHostError);
  const withoutLaw = { ...data, source: { ...data.source, laws: data.source.laws.slice(1) } };
  assert.throws(() => {
    validateSnapshot(withoutLaw, wedge);
  }, /Regole di legge/);
});

const ALL_CASES: readonly EuroJourneyCaseId[] = [...TABLE_CASE_IDS, "family"];

// Il primo anno in cui un paniere ha il dato: la benzina parte con il Bollettino (2005).
function firstYear(data: EuroJourneySnapshot, basket: (typeof BASKET_IDS)[number]): number {
  return basket === "fuel" ? Math.max(data.coverage.startYear, data.fuel.years[0]?.year ?? data.coverage.latestYear) : data.coverage.startYear;
}

void test("il viaggio torna al centesimo: ogni euro di costo del lavoro finisce in una delle cinque destinazioni", async () => {
  const data = await snapshot();
  for (const caseId of ALL_CASES) {
    for (const basket of BASKET_IDS) {
      for (let year = firstYear(data, basket); year <= data.coverage.latestYear; year += 1) {
        const value = must(journey(data, caseId, basket, year), `${caseId} ${basket} ${year}`);
        const amounts = outflowAmounts(value);
        const spent = OUTFLOW_IDS.reduce((sum, id) => sum + amounts[id], 0) + value.goods;
        // Costo del lavoro più trasferimenti ricevuti: le cinque destinazioni li esauriscono.
        assert.ok(Math.abs(spent - (value.labourCost + value.transfers)) < 0.01, `${caseId} ${basket} ${year}`);
        assert.ok(Math.abs(value.goods + value.consumptionTaxes - value.net) < 0.01);
      }
    }
  }
});

// Consegna, «Viaggio»: continuità di ogni passaggio, componenti arrotondate e residuo dichiarati.
void test("il waterfall: ogni passaggio è il precedente meno l'uscita stampata, e il carrello è il residuo, per ogni single e ogni anno", async () => {
  const data = await snapshot();
  for (const caseId of TABLE_CASE_IDS) {
    for (let year = data.coverage.startYear; year <= data.coverage.latestYear; year += 1) {
      const value = must(journey(data, caseId, "average", year), `${caseId} ${year}`);
      const { outflows, residual, rows } = roundedJourney(value);
      const amounts = outflowAmounts(value);
      assert.deepEqual(
        rows.map(row => row.kind),
        ["start", "step", "step", "step", "step", "end"]
      );
      assert.equal(rows[0]?.after, 100);
      for (const [index, id] of OUTFLOW_IDS.entries()) {
        const row = must(rows[index + 1], `riga ${id}`);
        const previous = must(rows[index], `riga prima di ${id}`);
        // Ogni uscita è la sua quota vera arrotondata, e riparte da quello che restava.
        assert.equal(outflows[id], Math.round((amounts[id] / value.labourCost) * 100), `${caseId} ${year} ${id}`);
        assert.equal(row.before, previous.after, `${caseId} ${year} ${id}`);
        assert.equal(row.after, row.before - outflows[id], `${caseId} ${year} ${id}`);
        assert.equal(row.change, -outflows[id]);
        // La barra galleggia fra dopo e prima: finisce dove comincia la barra di prima.
        assert.equal(row.offset, row.after);
        assert.ok(Math.abs(row.offset + row.width - row.before) < 1e-9);
      }
      const end = must(rows.at(-1), "ultima riga");
      assert.equal(end.after, residual);
      assert.equal(residual, 100 - OUTFLOW_IDS.reduce((sum, id) => sum + outflows[id], 0));
      assert.equal(end.width, residual);
      // Il residuo sta a meno di due euro dal valore non arrotondato dei beni.
      assert.ok(Math.abs(residual - (value.goods / value.labourCost) * 100) < 2, `${caseId} ${year}: ${residual}`);
    }
  }
});

void test("waterfallRows: un'uscita nulla non ha barra, e una scala più larga del totale accorcia tutte le righe allo stesso modo", () => {
  assert.deepEqual(
    waterfallRows(100, [30, 0, 20]).map(row => [row.before, row.after, row.offset, row.width]),
    [
      [0, 100, 0, 100],
      [100, 70, 70, 30],
      [70, 70, 70, 0],
      [70, 50, 50, 20],
      [0, 50, 0, 50]
    ]
  );
  assert.deepEqual(
    waterfallRows(100, [30], 200).map(row => [row.offset, row.width]),
    [
      [0, 50],
      [35, 15],
      [0, 35]
    ]
  );
});

// La pagina: il caso dello stipendio medio, l'ultimo anno, e le frasi e i disegni scritti con le cifre
// arrotondate del modello (roundedJourney).
void test("la pagina: stipendio medio, ultimo anno, le quattro tappe dei 100 euro e le pile delle uscite che con il carrello fanno 100", async () => {
  const data = await snapshot();
  const year = data.coverage.latestYear;
  const item = findCase(data, PAGE_CASE);
  assert.equal(item.code, "P1_NCH_AW100", "il caso della consegna: single senza figli, 100% del salario medio");
  const value = must(journey(data, PAGE_CASE, "average", year), "ultimo anno");
  const { outflows, residual } = roundedJourney(value);
  const texts = must(journeyTexts(translator({}), "it-IT", data), "frasi della pagina");
  const widths = must(journeyWidths(data), "larghezze della pagina");
  const heights = must(journeyHeights(data), "altezze della pagina");
  const classes = must(journeyClasses(data), "classi della pagina");
  const net = 100 - outflows.employer - outflows.employee - outflows.incomeTax;
  // L'apertura mette accanto le due cifre: quella in busta paga e quella nel carrello.
  assert.match(
    must(texts["journey-lead"], "frase"),
    new RegExp(`^Nel ${year}, di 100 euro spesi da un’azienda .*, ${net} arrivano in busta paga e circa ${residual} restano nel carrello in beni e servizi\\.$`)
  );
  // Le quattro tappe: 100, il lordo, il netto e il carrello, ognuna la precedente meno le uscite stampate.
  const stages = [100, 100 - outflows.employer, 100 - outflows.employer - outflows.employee - outflows.incomeTax, residual];
  stages.forEach((stage, index) => {
    assert.equal(texts[`journey-stage-${index + 1}-value`], `${stage}\u00a0€`, `tappa ${index + 1}`);
  });
  for (const id of OUTFLOW_IDS) assert.equal(texts[`journey-step-${id}`], `\u2212${outflows[id]}\u00a0€`, id);
  // Ogni binario è largo 100: quello che resta più le uscite già tolte, ognuna larga quanto la sua cifra.
  const stageIds = [[], ["employer"], ["employer", "employee", "incomeTax"], [...OUTFLOW_IDS]] as const;
  stageIds.forEach((ids, index) => {
    const keep = Number.parseFloat(must(widths[`journey-stage-${index + 1}-keep`], "resta"));
    assert.equal(keep, stages[index], `tappa ${index + 1}: quello che resta`);
    const pieces = ids.map(id => Number.parseFloat(must(widths[`journey-stage-${index + 1}-${id}`], id)));
    ids.forEach((id, at) => {
      assert.equal(pieces[at], outflows[id], `tappa ${index + 1}: ${id}`);
    });
    assert.equal(keep + pieces.reduce((sum, piece) => sum + piece, 0), 100, `tappa ${index + 1}: il binario fa 100`);
  });
  // Le quattro pile, nell'ordine del viaggio; con il carrello fanno 100. I due gruppi le sommano.
  const printed = OUTFLOW_IDS.map(id => Number.parseInt(must(texts[`journey-out-${id}-value`], "cifra della pila"), 10));
  assert.deepEqual(
    printed,
    OUTFLOW_IDS.map(id => outflows[id])
  );
  const total = printed.reduce((sum, amount) => sum + amount, 0);
  assert.equal(total + residual, 100, "le pile e il carrello fanno 100");
  assert.equal(texts["journey-group-contributions"], `${outflows.employer + outflows.employee}\u00a0€`);
  assert.equal(texts["journey-group-taxes"], `${outflows.incomeTax + outflows.consumption}\u00a0€`);
  assert.equal(texts["journey-out-title"], `Gli altri ${total}\u00a0euro: quanti in contributi e quanti in tasse?`);
  const contributions = outflows.employer + outflows.employee;
  const taxes = outflows.incomeTax + outflows.consumption;
  assert.equal(texts["journey-out-label"], `Contributi e tasse, ${year}`);
  assert.equal(texts["journey-out-value"], `${contributions}\u00a0€ e ${taxes}\u00a0€`);
  assert.equal(texts["journey-out-note"], "ogni 100\u00a0euro spesi dall’azienda.");
  // La risposta sono i due gruppi; le pile hanno tante monete quanti i loro euro stampati.
  assert.equal(classes["journey-group-contributions"], "tone-1 is-answer");
  assert.equal(classes["journey-group-taxes"], "tone-2 is-answer");
  for (const id of OUTFLOW_IDS) {
    assert.equal(heights[`journey-out-${id}`], `calc(${outflows[id]} * var(--coin))`);
    assert.equal(classes[`journey-out-${id}`], `coin-stack ${outflowTone(id)}`, id);
  }
  // Il caso Eurostat in importi annui, come pubblicati, nei dettagli.
  const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 });
  assert.equal(texts["journey-pay-gross"], `${integer.format(earningsFor(item, year).gross)}\u00a0€`);
  assert.doesNotMatch(must(texts["journey-pay-caption"], "didascalia"), /P1_NCH_AW100/);
  const tenths = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  assert.ok(must(texts["journey-cart-exact"], "senza arrotondare").includes(`${tenths.format((value.goods / value.labourCost) * 100)}\u00a0€`));
  // In inglese le stesse cifre, con la frase tradotta.
  const english = must(journeyTexts(translator(EN), "en-GB", data), "frasi in inglese");
  assert.match(
    must(english["journey-lead"], "frase inglese"),
    new RegExp(`${net} reach the payslip and about ${residual} are left in the basket as goods and services\\.$`)
  );
});

// La prima domanda: Azienda, Lordo, Netto, Acquisti. Ogni bottone ha una frase sola con le cifre
// stampate sul disegno; Netto è la scelta di partenza ed è la frase che il lettore vede; sotto il disegno
// il caso del modello. Le cifre vengono dallo snapshot: se cambia
// il costo del lavoro cambiano le frasi.
void test("la prima domanda: quattro tappe da scegliere, ognuna con le sue cifre, Netto per primo, e il caso del modello", async () => {
  const data = await snapshot();
  const year = data.coverage.latestYear;
  const pickOf = (texts: Readonly<Record<string, string>>, id: string): string => must(texts[`journey-pick-${id}`], id);
  const check = (source: EuroJourneySnapshot): void => {
    const value = must(journey(source, PAGE_CASE, "average", year), "ultimo anno");
    const { outflows, residual } = roundedJourney(value);
    const gross = 100 - outflows.employer;
    const net = gross - outflows.employee - outflows.incomeTax;
    const texts = must(journeyTexts(translator({}), "it-IT", source), "frasi");
    assert.deepEqual([...JOURNEY_PICKS], ["company", "gross", "net", "shopping"]);
    assert.equal(DEFAULT_PICK, "net", "si parte da Netto");
    assert.equal(
      pickOf(texts, "company"),
      `100\u00a0€ è quello che spende l’azienda: lo stipendio lordo più ${outflows.employer}\u00a0€ di contributi che versa lei.`
    );
    assert.equal(
      pickOf(texts, "gross"),
      `${gross}\u00a0€ è lo stipendio lordo, quello del contratto: i ${outflows.employer}\u00a0€ di contributi dell’azienda non ne fanno parte.`
    );
    assert.equal(
      pickOf(texts, "net"),
      `${net}\u00a0€ arrivano in busta paga: dal lordo escono ${outflows.employee}\u00a0€ di contributi del dipendente e ${outflows.incomeTax}\u00a0€ di imposta sul reddito.`
    );
    assert.equal(
      pickOf(texts, "shopping"),
      `Spendendo tutti i ${net}\u00a0€ netti, ${outflows.consumption}\u00a0€ sono IVA e accise dentro i prezzi: restano beni e servizi per circa ${residual}\u00a0€.`
    );
    assert.equal(texts["journey-pick-note"], pickOf(texts, "net"), "la frase in vista è quella di Netto");
    assert.equal(texts["journey-stage-3-value"], `${net}\u00a0€`, "la frase di Netto ha la cifra della sua tappa");
    assert.equal(
      texts["journey-case-note"],
      `Esempio di Eurostat, ${year}: una persona single senza figli con lo stipendio medio. Il calcolo suppone che spenda tutto, nelle stesse cose che comprano in media le famiglie. Cifre arrotondate all’euro.`
    );
    // I piccoli trasferimenti del netto pubblicato stanno nella tabella dei passaggi, se ci sono.
    const steps = must(journeyTables(translator({}), "it-IT", source), "tabelle").steps.rows.map(cells => cells[0]);
    assert.equal(steps.includes("Trasferimenti compresi nel netto"), Math.abs(value.transfers) >= 0.01);
    const english = must(journeyTexts(translator(EN), "en-GB", source), "inglese");
    for (const id of JOURNEY_PICKS) assert.notEqual(english[`journey-pick-${id}`], texts[`journey-pick-${id}`], `${id}: tradotta`);
  };
  check(data);
  // Un costo del lavoro più alto con lo stesso lordo: più contributi dell'azienda, frasi diverse.
  const richer: EuroJourneySnapshot = {
    ...data,
    cases: data.cases.map(item =>
      item.id === PAGE_CASE ? { ...item, years: item.years.map(row => (row.year === year ? { ...row, labourCost: row.labourCost * 1.2 } : row)) } : item
    )
  };
  check(richer);
  const before = must(journeyTexts(translator({}), "it-IT", data), "prima");
  const after = must(journeyTexts(translator({}), "it-IT", richer), "dopo");
  assert.notEqual(before["journey-pick-company"], after["journey-pick-company"], "le cifre seguono lo snapshot");
});

// La quinta domanda: la busta paga dei tre single del modello con le stesse regole della prima, così lo
// stipendio medio ha la cifra di «Netto».
void test("i tre stipendi: ognuno con il netto arrotondato come nella prima domanda, e il medio è quello dell'apertura", async () => {
  const data = await snapshot();
  const year = data.coverage.latestYear;
  const texts = must(journeyTexts(translator({}), "it-IT", data), "frasi");
  const widths = must(journeyWidths(data), "larghezze");
  const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 });
  const nets = TABLE_CASE_IDS.map(id => {
    const earnings = earningsFor(findCase(data, id), year);
    return Math.round((earnings.net / earnings.labourCost) * 100);
  });
  TABLE_CASE_IDS.forEach((id, index) => {
    const gross = earningsFor(findCase(data, id), year).gross;
    assert.equal(texts[`journey-case-${index + 1}-value`], `${must(nets[index], id)}\u00a0€ su 100`);
    assert.ok(must(texts[`journey-case-${index + 1}-name`], id).includes(`${integer.format(gross)}\u00a0€ lordi l’anno`), id);
    assert.equal(widths[`journey-case-${index + 1}-fill`], `${must(nets[index], id)}%`, `${id}: la barra è lunga quanto la cifra, sulla scala da 0 a 100`);
  });
  assert.equal(texts["journey-case-2-value"], `${texts["journey-stage-3-value"] ?? ""} su 100`, "lo stipendio medio ha la cifra della prima domanda");
  assert.equal(texts["journey-cases-value"], `${nets[0]}\u00a0€ contro ${must(nets.at(-1), "alto")}\u00a0€`);
  // Le barre sono quote su 100: la nota dice che in euro l'anno lo stipendio alto tiene di più, perché
  // nessuno legga «meno in busta paga» con un lordo più alto.
  const perYear = TABLE_CASE_IDS.map(id => must(journey(data, id, "average", year), id).net);
  assert.ok(must(perYear.at(-1), "alto") > must(perYear[0], "basso"), "con lo stipendio alto arrivano più euro l'anno");
  const hundreds = (amount: number): string => `${integer.format(Math.round(amount / 100) * 100)}\u00a0€`;
  assert.equal(
    texts["journey-cases-note"],
    `In un anno però con lo stipendio alto arriva di più: circa ${hundreds(must(perYear.at(-1), "alto"))} netti, contro ${hundreds(must(perYear[0], "basso"))}.`
  );
  const taxes = TABLE_CASE_IDS.map(id => roundedJourney(must(journey(data, id, "average", year), id)).outflows.incomeTax);
  assert.equal(
    texts["journey-cases-tax"],
    `Fra i tre casi cambia soprattutto l’imposta sul reddito: ${taxes[0]}\u00a0euro su 100 con lo stipendio basso, ${taxes[1]} con il medio, ${taxes[2]} con l’alto.`
  );
});

void test("le tabelle dei dettagli: importi annui, quote con un decimale e cifre del disegno, i tre single e i cinque panieri", async () => {
  const data = await snapshot();
  const tables = must(journeyTables(translator({}), "it-IT", data), "tabelle");
  const rounded = roundedJourney(must(journey(data, PAGE_CASE, "average", data.coverage.latestYear), "ultimo anno"));
  const last = must(tables.steps.rows.at(-1), "riga del carrello");
  assert.equal(last[0], "Beni e servizi nel carrello");
  assert.equal(last[3], `${rounded.residual}, il residuo`);
  assert.ok(tables.steps.rows.every(cells => cells.length === tables.steps.head.length));
  assert.deepEqual(
    tables.cases.rows.map(cells => cells[0]?.split(" (")[0]),
    ["Stipendio basso, 67% del medio", "Stipendio medio", "Stipendio alto, 167% del medio"]
  );
  assert.equal(tables.baskets.rows.length, BASKET_IDS.length);
  assert.match(must(litreSentence(translator({}), "it-IT", data), "frase del litro"), /^Un litro di benzina nel \d{4} costava in media/);
});

void test("i cinque panieri: lo stesso prelievo prima della spesa, cambia solo IVA e accise, e la benzina manca prima del 2005", async () => {
  const data = await snapshot();
  const fuelStart = firstYear(data, "fuel");
  assert.equal(fuelStart, 2005);
  for (const caseId of ALL_CASES) {
    for (let year = data.coverage.startYear; year <= data.coverage.latestYear; year += 1) {
      const comparison = basketComparison(data, caseId, year);
      assert.equal(comparison.carts.length + comparison.missing.length, BASKET_IDS.length);
      // Un dato che manca resta fra i mancanti: nessun paniere a zero.
      assert.deepEqual(comparison.missing, year < fuelStart ? ["fuel"] : [], `${caseId} ${year}`);
      for (const cart of comparison.carts) {
        // Beni, IVA e accise e prelievo fanno 100: il netto si spende tutto, in un solo tipo di cose.
        assert.ok(Math.abs(cart.goods + cart.consumptionTaxes + comparison.withheld - 100) < 1e-9, `${caseId} ${cart.basket} ${year}`);
        const value = must(journey(data, caseId, cart.basket, year), `${caseId} ${cart.basket} ${year}`);
        assert.ok(Math.abs(cart.goods - (value.goods / value.labourCost) * 100) < 1e-9);
      }
      const goods = comparison.carts.map(cart => cart.goods);
      assert.deepEqual(
        goods,
        [...goods].sort((left, right) => right - left),
        `${caseId} ${year}: dal valore più alto`
      );
      if (year >= fuelStart) assert.equal(comparison.carts.at(-1)?.basket, "fuel", `${caseId} ${year}: la benzina lascia meno beni`);
    }
  }
  // Il carburante non ha il prezzo senza tasse prima del 2005: nessun valore inventato.
  assert.equal(basketTaxShare(data, "fuel", 2004), null);
  assert.equal(journey(data, "average", "fuel", 2004), null);
});

// La terza domanda: lo scontrino fa 100, con le voci dalla più grande e l'ultima riga che chiude il totale.
void test("la spesa pubblica: le righe stampate fanno 100 euro, dalla voce più grande", async () => {
  const data = await snapshot();
  const { spending } = data;
  const texts = must(journeyTexts(translator({}), "it-IT", data), "frasi");
  const widths = must(journeyWidths(data), "larghezze");
  const classes = must(journeyClasses(data), "classi");
  const tenths = (key: string): number => Math.round(Number.parseFloat(must(texts[key], key).replace(",", ".")) * 10);
  assert.equal(texts["journey-uses-title"], "Contributi e tasse pagano la spesa pubblica: per che cosa?");
  assert.equal(texts["journey-uses-head"], `100\u00a0euro di spesa pubblica, ${spending.year}`);
  assert.equal(texts["journey-uses-label"], `Pensioni e anziani: la voce più grande, ${spending.year}`);
  const amounts = USE_IDS.map(id => useAmount(spending, id)).sort((left, right) => right - left);
  assert.equal(useAmount(spending, "pensions"), spending.oldAge + spending.survivors);
  assert.equal(useAmount(spending, "pensions") + useAmount(spending, "support"), spending.socialProtection, "le due righe fanno la protezione sociale");
  const lines = amounts.map((amount, index) => {
    const printed = tenths(`journey-use-${index + 1}-value`);
    assert.equal(printed, Math.round((amount / spending.total) * 1000), `riga ${index + 1}`);
    assert.ok(Math.abs(Number.parseFloat(must(widths[`journey-use-${index + 1}`], "barretta")) - (amount / must(amounts[0], "prima")) * 100) < 0.1);
    assert.equal(classes[`journey-use-${index + 1}`], index === 0 ? "receipt-line is-answer" : "receipt-line");
    return printed;
  });
  assert.equal(lines.reduce((sum, line) => sum + line, 0) + tenths("journey-use-rest-value"), 1000, "lo scontrino fa il suo totale");
  assert.equal(tenths("journey-uses-total"), 1000);
  assert.equal(tenths("journey-uses-value"), lines[0]);
  const table = must(journeyTables(translator({}), "it-IT", data), "tabelle").uses;
  assert.equal(table.rows.length, USE_IDS.length + 2);
  assert.equal(table.rows.at(-1)?.[2], "100,0");
});

// La quarta domanda: i 27 paesi in ordine, con l'Italia della classifica uguale al netto dell'apertura.
void test("gli altri paesi: 27 righe dal netto più alto, il posto dell'Italia e la stessa cifra della prima domanda", async () => {
  const data = await snapshot();
  const texts = must(journeyTexts(translator({}), "it-IT", data), "frasi");
  const classes = must(journeyClasses(data), "classi");
  const ranked = countryShares(data.countries.rows);
  assert.equal(ranked.length, 27);
  assert.deepEqual(
    ranked.map(row => row.net),
    ranked.map(row => row.net).sort((left, right) => right - left)
  );
  const place = ranked.findIndex(row => row.geo === "IT") + 1;
  const eu = Math.round((data.countries.eu.net / data.countries.eu.labourCost) * 100);
  assert.equal(texts["journey-countries-value"], texts["journey-stage-3-value"], "lo stesso netto della prima domanda");
  assert.equal(
    texts["journey-countries-note"],
    `Nell’UE ${eu}\u00a0€, sempre per una persona single con lo stipendio medio del suo paese. L’Italia è ${place}ª su 27.`
  );
  assert.equal(texts[`journey-rank-name-${place}`], "Italia");
  ranked.forEach((row, index) => {
    assert.equal(texts[`journey-rank-value-${index + 1}`], `${Math.round(row.net)}\u00a0€`, row.geo);
    assert.equal(must(classes[`journey-rank-row-${index + 1}`], row.geo).includes("is-answer"), row.geo === "IT", row.geo);
  });
  assert.equal(must(journeyTables(translator({}), "it-IT", data), "tabelle").countries.rows.length, 28, "i 27 paesi e l'UE");
});

const SPENDING_HEADER = "DATAFLOW,LAST UPDATE,freq,unit,sector,cofog99,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS";
const spendingLine = (code: string, year: number, value: number | ""): string =>
  `ESTAT:GOV_10A_EXP(1.0),04/09/26 23:00:00,A,MIO_EUR,S13,${code},TE,IT,${year},${value},,`;

void test("buildSpending prende l'ultimo anno con tutte le voci: una voce vuota non diventa zero", () => {
  const amounts = { TOTAL: 1000, GF1002: 250, GF1003: 50, GF10: 400, GF07: 130, GF04: 100, GF09: 80, GF0107: 70 } as const;
  const rows = [
    SPENDING_HEADER,
    ...Object.entries(amounts).map(([code, value]) => spendingLine(code, 2023, value)),
    ...Object.entries(amounts).map(([code, value]) => spendingLine(code, 2024, code === "GF07" ? "" : value + 1))
  ];
  assert.deepEqual(buildSpending(readSdmxTable(rows.join("\n"))), {
    year: 2023,
    total: 1000,
    oldAge: 250,
    survivors: 50,
    socialProtection: 400,
    health: 130,
    economy: 100,
    education: 80,
    debt: 70
  });
  assert.throws(() => buildSpending(readSdmxTable([SPENDING_HEADER, spendingLine("TOTAL", 2024, 1000)].join("\n"))), /Nessun anno completo/);
});

void test("buildCountries vuole i 27 paesi e l'UE nell'anno della pagina, e si ferma se ne manca uno", () => {
  const lines = (geos: readonly string[]): string =>
    [
      EARNINGS_HEADER,
      ...geos.flatMap(geo => [earningsLine("TOTAL", 2025, 100), earningsLine("NET", 2025, 60)].map(line => line.replace(",IT,", `,${geo},`)))
    ].join("\n");
  const all = buildCountries(readSdmxTable(lines([...COUNTRIES, "EU27_2020"])), 2025);
  assert.deepEqual(all.eu, { geo: "EU27_2020", labourCost: 100, net: 60 });
  assert.deepEqual(
    all.rows.map(row => row.geo),
    [...COUNTRIES]
  );
  assert.throws(() => buildCountries(readSdmxTable(lines([...COUNTRIES])), 2025), /EU27_2020/);
  assert.throws(() => buildCountries(readSdmxTable(lines([...COUNTRIES, "EU27_2020"])), 2024), /mancante/);
});

void test("la validazione rifiuta una spesa pubblica che non torna e una classifica incompleta o con un'altra Italia", async () => {
  const data = await snapshot();
  const wedge = wedgeOf(data);
  const spending = (patch: Partial<EuroJourneySnapshot["spending"]>): EuroJourneySnapshot => ({ ...data, spending: { ...data.spending, ...patch } });
  const rows = data.countries.rows;
  const countries = (patch: Partial<EuroJourneySnapshot["countries"]>): EuroJourneySnapshot => ({ ...data, countries: { ...data.countries, ...patch } });
  const broken: readonly (readonly [EuroJourneySnapshot, RegExp])[] = [
    [spending({ health: 0 }), /Spesa pubblica/],
    [spending({ total: data.spending.socialProtection }), /Spesa pubblica/],
    [spending({ oldAge: data.spending.socialProtection }), /Spesa pubblica/],
    [countries({ rows: rows.slice(1) }), /Elenco dei paesi/],
    [countries({ year: data.countries.year - 1 }), /Elenco dei paesi/],
    [countries({ rows: rows.map(row => (row.geo === "FR" ? { ...row, net: row.labourCost } : row)) }), /non plausibile per FR/],
    [countries({ rows: rows.map(row => (row.geo === "IT" ? { ...row, net: row.net + 1 } : row)) }), /non è il caso della pagina/]
  ];
  for (const [value, message] of broken)
    assert.throws(() => {
      validateSnapshot(value, wedge);
    }, message);
});

// Nei dettagli della seconda domanda: le tasse dentro 100 euro spesi. Prima la media di tutti gli acquisti, poi gli altri
// dal prezzo con più tasse; un paniere senza dato è omesso dal disegno e detto nei dettagli, mai zero.
void test("le tasse dentro i prezzi: la media per prima, poi dal prezzo con più tasse, e la benzina senza l'anno del Bollettino è omessa, non zero", async () => {
  const data = await snapshot();
  const t = translator({});
  const year = data.coverage.latestYear;
  const texts = must(journeyTexts(t, "it-IT", data), "frasi");
  const widths = must(journeyWidths(data), "larghezze");
  const tenths = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const share = (basket: (typeof BASKET_IDS)[number]): number => must(basketTaxShare(data, basket, year), basket) * 100;
  const others = BASKET_IDS.filter(basket => basket !== "average").sort((left, right) => share(right) - share(left));
  const order = ["average" as const, ...others];
  assert.deepEqual(others, ["fuel", "goods", "bar", "food"], "oggi: benzina, IVA ordinaria, ridotta, minima");
  order.forEach((basket, index) => {
    assert.equal(texts[`journey-basket-${index + 1}-value`], `${tenths.format(share(basket))}\u00a0€`, basket);
    assert.equal(
      widths[`journey-basket-${index + 1}-fill`],
      `${Math.round(share(basket) * 10) / 10}%`,
      `${basket}: la barra è lunga quanto la cifra stampata, sulla scala da 0 a 100`
    );
  });
  assert.equal(texts["journey-basket-1-name"], "In media, su tutti gli acquisti");
  assert.equal(texts["journey-baskets-value"], texts["journey-basket-1-value"], "la risposta è la media");
  assert.equal(texts["journey-baskets-missing"], "");
  const classes = must(journeyClasses(data), "classi");
  // La media è la risposta (in primario), gli altri prezzi in grigio.
  for (let index = 1; index <= BASKET_IDS.length; index += 1)
    assert.equal(
      classes[`journey-basket-${index}`],
      index === 1 ? "scale-bar is-answer tone-2" : "scale-bar tone-2",
      "le tasse dentro i prezzi nel colore delle imposte, come la loro pila"
    );
  // La tabella ha lo stesso ordine del disegno, con quanto resterebbe nel carrello in ogni scenario.
  const tables = must(journeyTables(t, "it-IT", data), "tabelle");
  assert.deepEqual(
    tables.baskets.rows.map(cells => cells[0]),
    order.map((_basket, index) => texts[`journey-basket-${index + 1}-name`])
  );
  const withoutFuel: EuroJourneySnapshot = { ...data, fuel: { ...data.fuel, years: data.fuel.years.filter(row => row.year !== year) } };
  const missing = must(journeyTexts(t, "it-IT", withoutFuel), "frasi senza benzina");
  const missingWidths = must(journeyWidths(withoutFuel), "larghezze senza benzina");
  assert.equal(missing["journey-basket-2-name"], "Vestiti e scarpe", "senza la benzina il secondo blocco è il successivo");
  assert.equal(missing["journey-basket-5-name"], "");
  assert.equal(missing["journey-basket-5-value"], "");
  assert.equal(missingWidths["journey-basket-5-fill"], "0%");
  assert.equal(journeyClasses(withoutFuel)?.["journey-basket-5"], "scale-bar is-missing-row");
  assert.match(must(missing["journey-baskets-missing"], "nota"), /^Dato non disponibile per il \d{4}: Benzina\.$/);
  assert.equal(litreIn(withoutFuel, year), null);
});

void test("le aliquote IVA seguono le date di legge, e un anno a cavallo è la media pesata sui giorni", () => {
  const standard = RATES.vatStandard;
  assert.equal(rateOn(standard, "2011-09-16"), 20);
  assert.equal(rateOn(standard, "2011-09-17"), 21);
  assert.equal(rateOn(standard, "2013-09-30"), 21);
  assert.equal(rateOn(standard, "2013-10-01"), 22);
  assert.ok(Math.abs(taxShareInYear(standard, 2012) - 21 / 121) < 1e-12);
  assert.ok(Math.abs(taxShareInYear(standard, 2014) - 22 / 122) < 1e-12);
  const mixed = taxShareInYear(standard, 2011);
  assert.ok(mixed > 20 / 120 && mixed < 21 / 121);
  assert.ok(Math.abs(averageRateInYear(standard, 2020) - 22) < 1e-9);
  assert.ok(Math.abs(taxShareInYear(RATES.vatSuperReduced, 2025) - 4 / 104) < 1e-12);
  assert.equal(rateOn(RATES.otherInvestments, "2011-12-31"), null, "prima del 2012 le aliquote cambiavano da prodotto a prodotto");
  assert.equal(rateOn(RATES.otherInvestments, "2014-07-01"), 26);
});

// La media per tratti deve dare lo stesso numero del conto giorno per giorno, che qui resta
// come riferimento: anni a cavallo di un cambio, anni bisestili, voci che partono il 1° gennaio.
void test("la media pesata per tratti coincide con il conto giorno per giorno e si ferma su un anno scoperto", () => {
  const dayByDay = (list: typeof RATES.vatStandard, year: number): number => {
    const total = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
    let share = 0;
    for (let day = 0; day < total; day += 1) {
      const rate = must(rateOn(list, new Date(Date.UTC(year, 0, 1 + day)).toISOString().slice(0, 10)), `aliquota del ${year}`);
      share += rate / (100 + rate);
    }
    return share / total;
  };
  for (let year = 2002; year <= 2026; year += 1) {
    for (const list of [RATES.vatStandard, RATES.vatReduced, RATES.vatSuperReduced, RATES.governmentBonds]) {
      assert.ok(Math.abs(taxShareInYear(list, year) - dayByDay(list, year)) < 1e-12, `${year}`);
    }
  }
  for (const year of [2012, 2013, 2014, 2015]) {
    assert.ok(Math.abs(taxShareInYear(RATES.stampDuty, year) - dayByDay(RATES.stampDuty, year)) < 1e-12, `bollo ${year}`);
    assert.ok(Math.abs(taxShareInYear(RATES.otherInvestments, year) - dayByDay(RATES.otherInvestments, year)) < 1e-12, `redditi ${year}`);
  }
  // Nel 2011 le aliquote degli altri investimenti non c'erano ancora: nessuna media inventata.
  assert.throws(() => taxShareInYear(RATES.otherInvestments, 2011), /Aliquota mancante il 2011-01-01/);
  const url = "https://www.normattiva.it/";
  assert.throws(() => taxShareInYear([{ since: "2012-07-01", rate: 20, reference: "prova", url }], 2012), /Aliquota mancante il 2012-01-01/);
  assert.throws(() => taxShareInYear([{ since: "1° luglio 2012", rate: 20, reference: "prova", url }], 2012), /Data non valida/);
});

void test("un litro si scompone in prodotto, accisa, IVA sul prodotto e IVA sull'accisa", async () => {
  const data = await snapshot();
  for (const row of data.fuel.years) {
    const litre = litreBreakdown(row.petrol, averageRateInYear(RATES.vatStandard, row.year));
    assert.ok(Math.abs(litre.product + litre.excise + litre.vatOnProduct + litre.vatOnExcise - litre.price) < 1e-9, String(row.year));
    // Un'accisa negativa vorrebbe dire che i due prezzi della fonte non tornano con l'aliquota.
    assert.ok(litre.excise > 0.4 && litre.excise < 0.9, `${row.year}: accisa ${litre.excise}`);
  }
});

// La guardia è quella che usa la pagina quando legge lo snapshot: una sezione rotta deve
// fermarsi lì, non arrivare ai calcoli come NaN.
void test("isEuroJourneySnapshot rifiuta consumi, rendimenti, carburante, aliquote e dataset malformati", async () => {
  const data = await snapshot();
  assert.equal(isEuroJourneySnapshot(data), true);
  const firstConsumption = must(data.consumption[0], "primo anno dei consumi");
  const firstFuel = must(data.fuel.years[0], "primo anno del carburante");
  const firstDataset = must(data.source.datasets[0], "primo dataset");
  const broken: readonly (readonly [string, unknown])[] = [
    ["consumi con un importo testuale", { ...data, consumption: [{ ...firstConsumption, vat: "12" }] }],
    ["rendimento senza valore", { ...data, bondYields: [{ year: 2002 }] }],
    ["anno della benzina senza settimane", { ...data, fuel: { ...data.fuel, years: [{ ...firstFuel, weeks: null }] } }],
    ["anno della benzina senza prezzi", { ...data, fuel: { ...data.fuel, years: [{ year: firstFuel.year, weeks: firstFuel.weeks }] } }],
    ["ultima settimana senza data", { ...data, fuel: { ...data.fuel, latest: { petrol: data.fuel.latest.petrol } } }],
    ["ultima settimana con un prezzo mancante", { ...data, fuel: { ...data.fuel, latest: { ...data.fuel.latest, petrol: { withTaxes: 1.8 } } } }],
    [
      "aliquota con la data numerica",
      { ...data, rates: { ...data.rates, vatStandard: [{ since: 2011, rate: 21, reference: "prova", url: "https://www.normattiva.it/" }] } }
    ],
    ["aliquota senza norma", { ...data, rates: { ...data.rates, stampDuty: [{ since: null, rate: 0.2, url: "https://www.normattiva.it/" }] } }],
    ["aliquota senza il testo ufficiale", { ...data, rates: { ...data.rates, stampDuty: [{ since: null, rate: 0.2, reference: "prova" }] } }],
    ["aliquote senza il bollo", { ...data, rates: { ...data.rates, stampDuty: undefined } }],
    ["regole di legge mancanti", { ...data, source: { ...data.source, laws: undefined } }],
    ["interruzioni di serie mancanti", { ...data, coverage: { startYear: data.coverage.startYear, latestYear: data.coverage.latestYear } }],
    ["interruzione di serie scritta come testo", { ...data, coverage: { ...data.coverage, breakYears: ["2024"] } }],
    [
      "regola sull'accisa senza indirizzo",
      { ...data, source: { ...data.source, laws: data.source.laws.map(law => ({ id: law.id, reference: law.reference })) } }
    ],
    ["spesa pubblica mancante", { ...data, spending: undefined }],
    ["spesa pubblica con una voce testuale", { ...data, spending: { ...data.spending, health: "130" } }],
    ["paesi senza l'UE", { ...data, countries: { ...data.countries, eu: undefined } }],
    ["paese senza il netto", { ...data, countries: { ...data.countries, rows: [{ geo: "IT", labourCost: 1 }] } }],
    ["dataset senza indirizzo", { ...data, source: { ...data.source, datasets: [{ ...firstDataset, apiUrl: undefined }] } }]
  ];
  for (const [label, value] of broken) assert.equal(isEuroJourneySnapshot(value), false, label);
});

void test("journeyFor separa gli assegni dagli altri trasferimenti e tiene il netto come pubblicato", () => {
  // Netto 66 contro lordo meno contributi e imposte 54: 12 di trasferimenti, 9 di assegni e 3 non scomposti.
  const value = journeyFor({ year: 2025, labourCost: 100, gross: 76, employeeContributions: 7, incomeTax: 15, familyAllowances: 9, net: 66, flag: "" }, 0.15);
  assert.equal(value.employerContributions, 24);
  assert.equal(value.transfers, 12);
  assert.equal(value.otherTransfers, 3);
  assert.ok(Math.abs(value.goods - 66 * 0.85) < 1e-9);
  // Una differenza sotto il centesimo è arrotondamento della fonte, non un trasferimento.
  assert.equal(
    journeyFor({ year: 2020, labourCost: 100, gross: 76, employeeContributions: 7, incomeTax: 15, familyAllowances: 0, net: 54.004, flag: "" }, 0.15)
      .otherTransfers,
    0
  );
});
