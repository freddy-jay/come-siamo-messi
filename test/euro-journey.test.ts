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
  buildFuel,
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
  CASE_IDS,
  MILESTONE_IDS,
  OUTFLOW_IDS,
  PAGE_CASE_IDS,
  STEP_IDS,
  allocateCoins,
  averageRateInYear,
  basketComparison,
  basketStartYear,
  basketTaxShare,
  coinMilestones,
  coinsFigures,
  companyPerGross,
  earningsFor,
  euroJourneyLeadInput,
  findCase,
  freedomDay,
  journey,
  journeyFor,
  litreBreakdown,
  priceLevel,
  rateOn,
  savingsPath,
  stepAmounts,
  taxShareInYear
} from "../src/site/euro-journey-model.ts";
import { must } from "../src/site/errors.ts";
import { euroJourneyLead, translator } from "../src/site/leads.ts";
import { OfficialHostError, SnapshotShapeError } from "../scripts/errors.ts";
import { isEuroJourneySnapshot, isInflationSnapshot, type EuroJourneyFuelWeek, type EuroJourneySnapshot, type InflationSnapshot } from "../src/site/types.ts";

const SNAPSHOT_PATH = fileURLToPath(new URL("../public/data/euro-journey.json", import.meta.url));
const INFLATION_PATH = fileURLToPath(new URL("../public/data/inflation.json", import.meta.url));

async function snapshot(): Promise<EuroJourneySnapshot> {
  const parsed: unknown = JSON.parse(await readFile(SNAPSHOT_PATH, "utf8"));
  if (!isEuroJourneySnapshot(parsed)) throw new SnapshotShapeError(SNAPSHOT_PATH, "Snapshot euro-journey.json non nella forma attesa");
  return parsed;
}

async function inflation(): Promise<InflationSnapshot> {
  const parsed: unknown = JSON.parse(await readFile(INFLATION_PATH, "utf8"));
  if (!isInflationSnapshot(parsed)) throw new SnapshotShapeError(INFLATION_PATH, "Snapshot inflation.json non nella forma attesa");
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
    [...CASE_IDS]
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

void test("il viaggio torna al centesimo: ogni euro di costo del lavoro finisce in una delle cinque destinazioni", async () => {
  const data = await snapshot();
  for (const caseId of CASE_IDS) {
    for (const basket of BASKET_IDS) {
      for (let year = basketStartYear(data, basket); year <= data.coverage.latestYear; year += 1) {
        const value = must(journey(data, caseId, basket, year), `${caseId} ${basket} ${year}`);
        const amounts = stepAmounts(value);
        const spent = STEP_IDS.reduce((sum, id) => sum + amounts[id], 0);
        // Costo del lavoro più trasferimenti ricevuti: le cinque destinazioni li esauriscono.
        assert.ok(Math.abs(spent - (value.labourCost + value.transfers)) < 0.01, `${caseId} ${basket} ${year}`);
        assert.ok(Math.abs(value.goods + value.consumptionTaxes - value.net) < 0.01);
        assert.ok(value.labourPerGoods > 1 && value.labourPerGoods < 10, `${caseId} ${basket} ${year}: ${value.labourPerGoods}`);
        // Le cento monete del costo del lavoro fanno cento; i trasferimenti sono monete in più.
        const coins = allocateCoins(value);
        assert.equal(
          STEP_IDS.reduce((sum, id) => sum + coins.counts[id], 0),
          100,
          `${caseId} ${basket} ${year}`
        );
        assert.equal(coins.extra, Math.max(0, Math.round((value.transfers / value.labourCost) * 100)));
        assert.ok(STEP_IDS.every(id => coins.counts[id] >= 0));
      }
    }
  }
});

// Le uscite si contano sulle cento monete del costo del lavoro, e i trasferimenti aggiungono solo
// monete di merce: due profili con lo stesso costo del lavoro e gli stessi contributi hanno le
// stesse monete di contributi. Prima la famiglia ne prendeva 25 del datore contro 24 dello
// stipendio medio, perché tutto si ridivideva sul totale con gli assegni.
void test("monete: la famiglia e lo stipendio medio hanno le stesse monete di contributi, e gli assegni sono monete di merce in più", async () => {
  const data = await snapshot();
  for (let year = data.coverage.startYear; year <= data.coverage.latestYear; year += 1) {
    const average = must(journey(data, "average", "average", year), `medio ${year}`);
    const family = must(journey(data, "family", "average", year), `famiglia ${year}`);
    assert.equal(family.labourCost, average.labourCost, `${year}: stesso costo del lavoro`);
    const averageCoins = allocateCoins(average);
    const familyCoins = allocateCoins(family);
    assert.equal(familyCoins.counts.employer, averageCoins.counts.employer, `${year}: contributi del datore`);
    assert.ok(familyCoins.extra > 0, `${year}: gli assegni per i figli sono monete in più`);
    // La merce della famiglia sulle cento monete più le monete in più: nessuna uscita diventa merce.
    const outflows = familyCoins.counts.employer + familyCoins.counts.employee + familyCoins.counts.incomeTax + familyCoins.counts.consumption;
    assert.equal(familyCoins.counts.goods, 100 - outflows);
  }
  // Lo stipendio basso del 2025 ha una moneta di trasferimenti, lo stipendio medio nessuna: la
  // risposta, le monete e la legenda contano tutte sulle stesse cento.
  const low = allocateCoins(must(journey(data, "low", "average", data.coverage.latestYear), "basso"));
  const average = allocateCoins(must(journey(data, "average", "average", data.coverage.latestYear), "medio"));
  assert.equal(
    STEP_IDS.reduce((sum, id) => sum + low.counts[id], 0),
    100
  );
  assert.equal(average.extra, 0);
  assert.deepEqual(average.counts, { employer: 24, employee: 7, incomeTax: 16, consumption: 8, goods: 45 });
});

// La scala della prima scheda passa dalle due cifre che il lettore conosce dalla busta paga, il
// lordo e il netto. Escono dalle stesse monete delle uscite, con una regola sola: così 100 meno i
// contributi dell'azienda fa il lordo scritto, il lordo meno contributi tuoi e imposte fa il netto
// scritto, il netto meno IVA e accise fa il carrello scritto, che è la risposta della pagina.
void test("la scala: lordo, netto e carrello escono dalle monete e tornano con le loro sottrazioni, per ogni single e ogni anno", async () => {
  const data = await snapshot();
  for (const caseId of PAGE_CASE_IDS) {
    for (let year = data.coverage.startYear; year <= data.coverage.latestYear; year += 1) {
      const value = must(journey(data, caseId, "average", year), `${caseId} ${year}`);
      const coins = allocateCoins(value);
      const stairs = coinMilestones(coins);
      const name = `${caseId} ${year}`;
      assert.equal(stairs.company, 100, name);
      assert.equal(stairs.company - coins.counts.employer, stairs.gross, `${name}: 100 meno i contributi dell'azienda fa il lordo`);
      assert.equal(stairs.gross - coins.counts.employee - coins.counts.incomeTax, stairs.net, `${name}: il lordo meno contributi e imposte fa il netto`);
      assert.equal(stairs.net - coins.counts.consumption, stairs.cart, `${name}: il netto meno IVA e accise fa il carrello`);
      assert.equal(stairs.cart, coins.counts.goods, `${name}: il carrello della scala è la moneta della risposta`);
      assert.ok(stairs.company > stairs.gross && stairs.gross > stairs.net && stairs.net > stairs.cart && stairs.cart > 0, `${name}: la scala scende`);
      // Una tappa sta al più a una moneta dalla sua quota arrotondata da sola: è il prezzo di una
      // scala che torna con le sue sottrazioni. Il lordo ha una sola uscita prima di sé, e coincide.
      const share = (amount: number): number => Math.round((amount / value.labourCost) * 100);
      assert.equal(stairs.gross, share(value.gross), `${name}: il lordo`);
      assert.ok(Math.abs(stairs.net - share(value.net)) <= 1, `${name}: netto ${stairs.net} contro ${share(value.net)}`);
      assert.ok(Math.abs(stairs.cart - share(value.goods)) <= 1, `${name}: carrello ${stairs.cart} contro ${share(value.goods)}`);
    }
  }
});

void test("la scala della pagina: stipendio medio, ultimo anno, 100, 76, 53 e 45, ognuna la quota vera arrotondata", async () => {
  const data = await snapshot();
  const year = data.coverage.latestYear;
  const value = must(journey(data, "average", "average", year), "stipendio medio");
  const coins = allocateCoins(value);
  const stairs = coinMilestones(coins);
  assert.deepEqual(stairs, { company: 100, gross: 76, net: 53, cart: 45 });
  // Per il profilo che la pagina mostra, ogni tappa è anche la sua quota arrotondata da sola: se uno
  // snapshot nuovo le separa, la scala e lo scontrino dei dettagli direbbero due numeri diversi.
  const share = (amount: number): number => Math.round((amount / value.labourCost) * 100);
  assert.deepEqual(stairs, { company: 100, gross: share(value.gross), net: share(value.net), cart: share(value.goods) });
  // La lettura al contrario: per 100 euro di lordo l'azienda spende il lordo più i suoi contributi.
  assert.ok(Math.abs(companyPerGross(value) - (100 + (value.employerContributions / value.gross) * 100)) < 1e-9);
  assert.equal(Math.round(companyPerGross(value)), 132);

  // Le cifre come le scrivono la pagina e scripts/build-leads.ts: tappe, larghezze, uscite col meno vero.
  const t = translator({});
  const figures = coinsFigures(t, "it-IT", "average", year, value);
  assert.equal(figures.answer.label, `Stipendio medio, ${year}: spesa nel carrello su 100 euro che l’azienda spende per te`);
  assert.equal(figures.answer.value, "45 su 100");
  for (const id of MILESTONE_IDS) assert.deepEqual(figures.milestones[id], { value: String(stairs[id]), width: `${stairs[id]}%` }, id);
  for (const id of OUTFLOW_IDS) assert.equal(figures.outflows[id], `−${coins.counts[id]}`, id);
  assert.equal(figures.perGross.value, "132\u00a0euro");
  assert.ok(!JSON.stringify(figures).includes("costo del lavoro"), "il nome tecnico non sta nella scheda");

  // La frase d'apertura: il carrello, il netto sul conto, IVA e accise; le tre cifre della scala.
  const input = must(euroJourneyLeadInput(data), "frase d'apertura");
  assert.deepEqual(input, { goods: stairs.cart, net: stairs.net, consumption: coins.counts.consumption });
  assert.equal(input.net - input.consumption, input.goods, "netto meno IVA e accise fa il carrello");
  assert.deepEqual(euroJourneyLead(t, input), {
    answer: "45 su 100 finiscono nel carrello.",
    detail: "Sul tuo conto ne arrivano 53; 8 sono IVA e accise in quello che compri."
  });
});

void test("i cinque carrelli: lo stesso prelievo prima della spesa, cambia solo IVA e accise, e la benzina manca prima del 2005", async () => {
  const data = await snapshot();
  const fuelStart = basketStartYear(data, "fuel");
  for (const caseId of CASE_IDS) {
    for (let year = data.coverage.startYear; year <= data.coverage.latestYear; year += 1) {
      const comparison = basketComparison(data, caseId, year);
      assert.equal(comparison.carts.length + comparison.missing.length, BASKET_IDS.length);
      // Un dato che manca resta fra i mancanti: nessun carrello a zero.
      assert.deepEqual(comparison.missing, year < fuelStart ? ["fuel"] : [], `${caseId} ${year}`);
      for (const cart of comparison.carts) {
        // Carrello, IVA e accise e prelievo fanno 100: il netto si spende tutto, in un solo tipo di cose.
        assert.ok(Math.abs(cart.goods + cart.consumptionTaxes + comparison.withheld - 100) < 1e-9, `${caseId} ${cart.basket} ${year}`);
        const value = must(journey(data, caseId, cart.basket, year), `${caseId} ${cart.basket} ${year}`);
        assert.ok(Math.abs(cart.goods - (value.goods / value.labourCost) * 100) < 1e-9);
        assert.ok(Math.abs(cart.labourPerGoods - value.labourPerGoods) < 1e-12);
      }
      const goods = comparison.carts.map(cart => cart.goods);
      assert.deepEqual(
        goods,
        [...goods].sort((left, right) => right - left),
        `${caseId} ${year}: dal carrello più pieno`
      );
      if (year >= fuelStart) assert.equal(comparison.carts.at(-1)?.basket, "fuel", `${caseId} ${year}: la benzina ha il carrello più vuoto`);
      // La famiglia riceve gli assegni per i figli: il prelievo è più basso di contributi e imposte.
      const row = earningsFor(findCase(data, caseId), year);
      const taxes = ((row.labourCost - row.gross + row.employeeContributions + row.incomeTax) / row.labourCost) * 100;
      assert.ok(Math.abs(taxes - comparison.transfers - comparison.withheld) < 1e-9, `${caseId} ${year}`);
      if (caseId === "family") assert.ok(comparison.transfers > 1, `${year}: ${comparison.transfers}`);
    }
  }
});

void test("la risposta della pagina, stipendio medio e spesa media, sta intorno ai due euro di lavoro per un euro nel carrello", async () => {
  const data = await snapshot();
  const latest = must(journey(data, "average", "average", data.coverage.latestYear), "anno più recente");
  const first = must(journey(data, "average", "average", data.coverage.startYear), "2002");
  for (const value of [latest, first]) {
    assert.ok(value.labourPerGoods > 1.9 && value.labourPerGoods < 2.6, String(value.labourPerGoods));
    assert.ok(value.labourPerSpent < value.labourPerGoods);
    assert.ok(value.consumptionShare > 0.1 && value.consumptionShare < 0.2);
  }
  // Il carburante non ha il prezzo senza tasse prima del 2005: nessun valore inventato.
  assert.equal(basketTaxShare(data, "fuel", 2004), null);
  assert.equal(journey(data, "average", "fuel", 2004), null);
  assert.equal(basketStartYear(data, "fuel"), 2005);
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

void test("il giorno di liberazione conta i giorni dell'anno, bisestili compresi", () => {
  assert.deepEqual(freedomDay(2025, 0.5), { dayOfYear: 183, month: 6, day: 2, daysInYear: 365 });
  assert.deepEqual(freedomDay(2024, 0.5), { dayOfYear: 183, month: 6, day: 1, daysInYear: 366 });
  assert.equal(freedomDay(2025, 0).dayOfYear, 1);
  assert.equal(freedomDay(2025, 1.2).dayOfYear, 365);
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

void test("lo scenario del risparmio parte dal 2002 con il livello dei prezzi ricavato dalla variazione ISTAT del 2003", async () => {
  const [data, prices] = await Promise.all([snapshot(), inflation()]);
  const base = must(priceLevel(prices, 2002), "livello 2002");
  assert.ok(Math.abs(base - 100 / 1.027) < 1e-9);
  assert.equal(priceLevel(prices, 2001), null);
  const path = savingsPath(data.bondYields, prices, RATES.governmentBonds, 2002, 1000);
  const [start] = path;
  assert.deepEqual(start, { year: 2002, needed: 1000, mattress: 1000, bondNet: 1000, bondGross: 1000, taxesPaid: 0, yieldRate: null, inflationRate: null });
  const last = must(path.at(-1), "ultimo anno");
  assert.equal(last.year, Math.min(prices.latestYear, data.bondYields.at(-1)?.year ?? 0));
  assert.ok(last.bondGross > last.bondNet && last.bondNet > last.needed && last.needed > last.mattress);
  assert.ok(Math.abs(last.needed - (1000 * must(priceLevel(prices, last.year), "livello finale")) / base) < 1e-9);
  // Le tasse pagate si sommano anno per anno sugli interessi del capitale già tassato: sono meno
  // della distanza fra il BTP senza tasse e quello dopo le tasse, che conta anche gli interessi
  // mancati sulle tasse pagate.
  let paid = 0;
  for (const [index, point] of path.entries()) {
    const previous = path[index - 1];
    if (previous === undefined || point.yieldRate === null) continue;
    paid += previous.bondNet * (point.yieldRate / 100) * (must(rateOn(RATES.governmentBonds, `${point.year}-12-31`), "aliquota") / 100);
    assert.ok(Math.abs(point.taxesPaid - paid) < 1e-9, String(point.year));
    // Il capitale dopo le tasse più le tasse di quell'anno fanno il capitale più tutti gli interessi.
    const taxOfYear = point.taxesPaid - previous.taxesPaid;
    assert.ok(Math.abs(point.bondNet + taxOfYear - previous.bondNet * (1 + point.yieldRate / 100)) < 1e-9, String(point.year));
  }
  assert.ok(last.taxesPaid > 0 && last.taxesPaid < last.bondGross - last.bondNet);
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
  assert.ok(Math.abs(value.labourPerGoods - 100 / (66 * 0.85)) < 1e-9);
  assert.ok(Math.abs(value.labourPerSpent - 100 / 66) < 1e-9);
  assert.ok(Math.abs(value.netTaxShare - (1 - (66 * 0.85) / 100)) < 1e-9);
  // Una differenza sotto il centesimo è arrotondamento della fonte, non un trasferimento.
  assert.equal(
    journeyFor({ year: 2020, labourCost: 100, gross: 76, employeeContributions: 7, incomeTax: 15, familyAllowances: 0, net: 54.004, flag: "" }, 0.15)
      .otherTransfers,
    0
  );
});
