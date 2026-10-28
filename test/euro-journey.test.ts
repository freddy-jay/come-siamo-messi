import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { CASES, JRC_FIRST_YEAR, SOURCE_DATASETS, buildCase, queryUrl, readSdmxTable, validateSnapshot } from "../scripts/sync-euro-journey.ts";
import {
  PAGE_CASE_IDS,
  PART_IDS,
  companyPerGross,
  euroJourneyLeadInput,
  journeyFigures,
  netSeries,
  per100,
  sharesOf,
  splitFor,
  wageSplit
} from "../src/site/euro-journey-model.ts";
import { must } from "../src/site/errors.ts";
import { euroJourneyLead, translator } from "../src/site/leads.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { isEuroJourneySnapshot, type EuroJourneySnapshot } from "../src/site/types.ts";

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

void test("solo Eurostat è accettato come fonte, e lo snapshot dichiara i due dataset che legge", async () => {
  for (const spec of SOURCE_DATASETS) {
    const url = new URL(queryUrl(spec));
    assert.equal(url.hostname, "ec.europa.eu");
    assert.ok(url.pathname.startsWith("/eurostat/api/dissemination/sdmx/2.1/data/"), spec.code);
  }
  const data = await snapshot();
  assert.deepEqual(
    data.source.datasets.map(item => item.code),
    ["earn_nt_net", "earn_nt_taxwedge"]
  );
  assert.equal(data.source.label, "Eurostat");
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
    CASES.map(item => item.id)
  );
});

void test("validateSnapshot rifiuta un cuneo che non torna, anni mancanti, un netto incoerente e fonti cambiate", async () => {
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
  const extra = {
    ...data,
    source: { ...data.source, datasets: [...data.source.datasets, { id: "fuel", code: "x", apiUrl: "https://example.org", updated: "2026-01-01" }] }
  };
  assert.throws(() => {
    validateSnapshot(extra, wedge);
  }, /Elenco delle fonti/);
});

// Le interruzioni di serie: tutte, in ordine, e fra queste il passaggio al Centro comune di ricerca.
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

void test("wageSplit tiene il netto come pubblicato e mette a parte i trasferimenti", () => {
  // Netto 66 contro lordo meno contributi e imposte 54: 12 di trasferimenti.
  const split = wageSplit({ year: 2025, labourCost: 100, gross: 76, employeeContributions: 7, incomeTax: 15, familyAllowances: 9, net: 66, flag: "" });
  assert.equal(split.employerContributions, 24);
  assert.equal(split.transfers, 12);
  assert.equal(split.net, 66);
  // Una differenza sotto il centesimo è arrotondamento della fonte, non un trasferimento.
  assert.equal(
    wageSplit({ year: 2020, labourCost: 100, gross: 76, employeeContributions: 7, incomeTax: 15, familyAllowances: 0, net: 54.004, flag: "" }).transfers,
    0
  );
});

void test("le quote su 100: il netto arrotondato da solo, le uscite col resto, le righe fanno 100, per ogni single e ogni anno", async () => {
  const data = await snapshot();
  for (const caseId of PAGE_CASE_IDS) {
    for (let year = data.coverage.startYear; year <= data.coverage.latestYear; year += 1) {
      const split = splitFor(data, caseId, year);
      const shares = sharesOf(split);
      const name = `${caseId} ${year}`;
      assert.equal(shares.net, Math.round(per100(split.net, split)), `${name}: il netto è la sua quota arrotondata`);
      assert.equal(shares.employer + shares.employee + shares.incomeTax + shares.net - shares.transfers, 100, `${name}: le righe fanno 100`);
      for (const [label, whole, value] of [
        ["contributi dell'azienda", shares.employer, split.employerContributions],
        ["contributi tuoi", shares.employee, split.employeeContributions],
        ["imposte", shares.incomeTax, split.incomeTax]
      ] as const)
        assert.ok(Math.abs(whole - per100(value, split)) < 1, `${name}: ${label} ${whole} contro ${per100(value, split).toFixed(2)}`);
      assert.equal(shares.gross, 100 - shares.employer, `${name}: il lordo è 100 meno i contributi dell'azienda`);
      assert.equal(shares.contributions, shares.employer + shares.employee);
    }
  }
});

void test("le tre schede e la frase d'apertura escono dalle stesse quote, nell'ultimo anno e nel primo", async () => {
  const data = await snapshot();
  const { startYear: first, latestYear: year } = data.coverage;
  const t = translator({});
  const figures = journeyFigures(t, "it-IT", data);
  const average = sharesOf(splitFor(data, "average", year));
  // 1. Le quattro righe dello stipendio medio: cifra e barra, in percento di 100.
  for (const id of PART_IDS) {
    const value = average[id];
    assert.deepEqual(figures.split.parts[id], { value: String(value), width: `${value}%` }, id);
  }
  assert.equal(figures.split.answer.value, `${average.net} su 100`);
  assert.equal(figures.split.answer.label, `Sul tuo conto, con lo stipendio medio, nel ${year}`);
  assert.match(figures.split.caption, new RegExp(`il lordo che leggi è ${average.gross}\\.`));
  // 2. I tre stipendi: dal basso, che tiene di più, all'alto; il lordo in euro sotto il nome.
  const nets = PAGE_CASE_IDS.map(id => Number(figures.wages.rows[id].value));
  assert.deepEqual(
    nets,
    [...nets].sort((left, right) => right - left),
    "dal basso all'alto il netto scende"
  );
  assert.equal(figures.wages.answer.value, `Da ${nets[0] ?? 0} a ${nets[2] ?? 0} su 100`);
  for (const id of PAGE_CASE_IDS) assert.match(figures.wages.rows[id].gross, /^\d{2}\.\d{3}\u00a0€ lordi l’anno$/, id);
  // 3. Il primo anno contro l'ultimo: la cifra dice le due quote, i punti stanno su di esse.
  for (const id of PAGE_CASE_IDS) {
    const before = sharesOf(splitFor(data, id, first)).net;
    const after = sharesOf(splitFor(data, id, year)).net;
    assert.deepEqual(figures.then.rows[id], { value: `${before} → ${after}`, from: `${before}%`, to: `${after}%` }, id);
  }
  assert.match(figures.then.caption, new RegExp(`^Rispetto al ${first}, lo stipendio basso tiene `));
  assert.match(figures.then.caption, /Dal 2024 Eurostat calcola con un altro modello/);
  assert.ok(!JSON.stringify(figures).includes("costo del lavoro"), "il nome tecnico non sta nelle schede");
  // La frase d'apertura: le cifre della prima scheda.
  const input = euroJourneyLeadInput(data);
  assert.deepEqual(input, { net: average.net, contributions: average.contributions, incomeTax: average.incomeTax, year });
  const lead = euroJourneyLead(t, input);
  assert.equal(lead.answer, `${average.net} su 100 arrivano sul tuo conto.`);
  assert.equal(
    lead.detail,
    `Con lo stipendio medio, nel ${year}: il resto va in contributi (${average.contributions}, soprattutto per la pensione) e imposte sul reddito (${average.incomeTax}).`
  );
  // Per lo stipendio medio il resto è proprio contributi più imposte: nessun trasferimento.
  assert.equal(average.transfers, 0);
  assert.equal(100 - average.net, average.contributions + average.incomeTax);
});

void test("la lettura al contrario e la serie dei dettagli", async () => {
  const data = await snapshot();
  const split = splitFor(data, "average", data.coverage.latestYear);
  // Per 100 euro di lordo l'azienda spende il lordo più i suoi contributi.
  assert.ok(Math.abs(companyPerGross(split) - (100 + (split.employerContributions / split.gross) * 100)) < 1e-9);
  assert.ok(companyPerGross(split) > 125 && companyPerGross(split) < 140, String(companyPerGross(split)));
  for (const id of PAGE_CASE_IDS) {
    const series = netSeries(data, id);
    assert.equal(series.length, data.coverage.latestYear - data.coverage.startYear + 1, id);
    assert.ok(
      series.every(point => point.value > 40 && point.value < 70),
      id
    );
    assert.deepEqual(
      series.filter(point => point.flag.includes("b")).map(point => point.year),
      data.coverage.breakYears,
      id
    );
  }
});

void test("isEuroJourneySnapshot rifiuta casi, interruzioni e dataset malformati", async () => {
  const data = await snapshot();
  assert.equal(isEuroJourneySnapshot(data), true);
  const firstCase = must(data.cases[0], "primo caso");
  const firstYear = must(firstCase.years[0], "primo anno");
  const firstDataset = must(data.source.datasets[0], "primo dataset");
  const broken: readonly (readonly [string, unknown])[] = [
    ["anno con un importo testuale", { ...data, cases: [{ ...firstCase, years: [{ ...firstYear, net: "12" }] }] }],
    ["anno senza segno di interruzione", { ...data, cases: [{ ...firstCase, years: [{ ...firstYear, flag: undefined }] }] }],
    ["interruzioni di serie mancanti", { ...data, coverage: { startYear: data.coverage.startYear, latestYear: data.coverage.latestYear } }],
    ["interruzione di serie scritta come testo", { ...data, coverage: { ...data.coverage, breakYears: ["2024"] } }],
    ["dataset senza indirizzo", { ...data, source: { ...data.source, datasets: [{ ...firstDataset, apiUrl: undefined }] } }],
    ["fonte senza data di lettura", { ...data, source: { ...data.source, retrievedAt: undefined } }]
  ];
  for (const [label, value] of broken) assert.equal(isEuroJourneySnapshot(value), false, label);
});
