import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEurostatCsv } from "./sync-households.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/pensions.json");
const EUROSTAT_HOST = /(^|\.)ec\.europa\.eu$/i;
const COHORT_AGES = [65, 66, 67];

// Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato
// armonizzato, i dati che l'Italia trasmette tramite ISTAT: ESSPROS (spesa, entrate e
// beneficiari della protezione sociale) ed EUROPOP (popolazione e previsioni demografiche).
// La chiave di interrogazione (dopo il codice dataset) è la combinazione di dimensioni SDMX
// verificata per isolare la sola serie annuale italiana.
export const SOURCE_DATASETS = [
  { id: "expenditureTotal", code: "spr_exp_pens", key: "A.TOTAL.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, totale" },
  { id: "expenditureOldAge", code: "spr_exp_pens", key: "A.OLD.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, vecchiaia" },
  { id: "expenditureSurvivors", code: "spr_exp_pens", key: "A.SRV.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, superstiti" },
  { id: "expenditureDisability", code: "spr_exp_pens", key: "A.DIS.TOTAL.MIO_EUR.IT", label: "Spesa pensionistica, invalidità" },
  { id: "receiptsTotal", code: "spr_rec_sumt", key: "A.TOTAL.MIO_EUR.IT", label: "Entrate della protezione sociale, totale" },
  { id: "receiptsContributions", code: "spr_rec_sumt", key: "A.SCO.MIO_EUR.IT", label: "Entrate della protezione sociale, contributi sociali" },
  { id: "receiptsGeneralGovernment", code: "spr_rec_sumt", key: "A.GOV_GEN.MIO_EUR.IT", label: "Entrate della protezione sociale, fiscalità generale" },
  { id: "receiptsOther", code: "spr_rec_sumt", key: "A.REC_OTH.MIO_EUR.IT", label: "Entrate della protezione sociale, altre entrate" },
  { id: "beneficiariesOldAge", code: "spr_pns_ben", key: "A.TOTAL.TOTAL.OLD.T.PER.IT", label: "Beneficiari di pensione, vecchiaia" },
  { id: "beneficiariesSurvivors", code: "spr_pns_ben", key: "A.TOTAL.TOTAL.SRV.T.PER.IT", label: "Beneficiari di pensione, superstiti" },
  { id: "beneficiariesDisability", code: "spr_pns_ben", key: "A.TOTAL.TOTAL.DIS.T.PER.IT", label: "Beneficiari di pensione, invalidità" },
  ...COHORT_AGES.map(age => ({
    id: `population${age}`,
    code: "demo_pjan",
    key: `A.NR.Y${age}.T.IT`,
    label: `Popolazione residente, ${age} anni`
  })),
  ...COHORT_AGES.map(age => ({
    id: `projection${age}`,
    code: "proj_23np",
    key: `A.BSL.T.Y${age}.PER.IT`,
    label: `Previsione di popolazione (scenario base), ${age} anni`
  }))
];

function eurostatUrl({ code, key }) {
  const url = new URL(`https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/${code}/${key}`);
  url.searchParams.set("format", "SDMX-CSV");
  if (!EUROSTAT_HOST.test(url.hostname)) throw new Error(`Fonte non ufficiale rifiutata: ${url.href}`);
  return url.href;
}

function toEuro(rows) {
  return rows.map(row => ({ ...row, value: row.value * 1_000_000 }));
}

function seriesToRows(rows, key) {
  return Object.fromEntries(rows.map(row => [row.year, row[key]]));
}

export function mergeYearRows(columns) {
  const years = new Set();
  for (const byYear of Object.values(columns)) for (const year of Object.keys(byYear)) years.add(Number(year));
  return [...years]
    .sort((left, right) => left - right)
    .map(year => {
      const row = { year };
      for (const [columnId, byYear] of Object.entries(columns)) {
        if (byYear[year] !== undefined) row[columnId] = byYear[year];
      }
      return row;
    });
}

export function buildCohorts(seriesByMeasure) {
  const observedByAge = Object.fromEntries(COHORT_AGES.map(age => [age, seriesToRows(seriesByMeasure[`population${age}`], "value")]));
  const projectedByAge = Object.fromEntries(COHORT_AGES.map(age => [age, seriesToRows(seriesByMeasure[`projection${age}`], "value")]));
  const lastObservedYear = Math.max(...Object.values(observedByAge).flatMap(byYear => Object.keys(byYear).map(Number)));
  const years = new Set();
  for (const byAge of [observedByAge, projectedByAge])
    for (const byYear of Object.values(byAge)) for (const year of Object.keys(byYear)) years.add(Number(year));
  return [...years]
    .sort((left, right) => left - right)
    .map(year => {
      const projected = year > lastObservedYear;
      const source = projected ? projectedByAge : observedByAge;
      const row = { year, projected };
      for (const age of COHORT_AGES) {
        const value = source[age][year];
        if (value !== undefined) row[`age${age}`] = value;
      }
      return row;
    })
    .filter(row => COHORT_AGES.some(age => row[`age${age}`] !== undefined));
}

export function buildSnapshot(seriesByMeasure) {
  const expenditure = mergeYearRows({
    total: seriesToRows(toEuro(seriesByMeasure.expenditureTotal), "value"),
    oldAge: seriesToRows(toEuro(seriesByMeasure.expenditureOldAge), "value"),
    survivors: seriesToRows(toEuro(seriesByMeasure.expenditureSurvivors), "value"),
    disability: seriesToRows(toEuro(seriesByMeasure.expenditureDisability), "value")
  });
  const receipts = mergeYearRows({
    total: seriesToRows(toEuro(seriesByMeasure.receiptsTotal), "value"),
    contributions: seriesToRows(toEuro(seriesByMeasure.receiptsContributions), "value"),
    generalGovernment: seriesToRows(toEuro(seriesByMeasure.receiptsGeneralGovernment), "value"),
    other: seriesToRows(toEuro(seriesByMeasure.receiptsOther), "value")
  });
  const beneficiaries = mergeYearRows({
    oldAge: seriesToRows(seriesByMeasure.beneficiariesOldAge, "value"),
    survivors: seriesToRows(seriesByMeasure.beneficiariesSurvivors, "value"),
    disability: seriesToRows(seriesByMeasure.beneficiariesDisability, "value")
  });
  const cohorts = buildCohorts(seriesByMeasure);
  const observedYears = [...expenditure, ...receipts, ...beneficiaries].map(row => row.year);
  const cohortObservedYears = cohorts.filter(row => !row.projected).map(row => row.year);

  return {
    source: {
      label: "Eurostat · spesa, entrate e beneficiari della protezione sociale; popolazione e previsioni demografiche per l'Italia",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito di ESSPROS (Sistema europeo di statistiche integrate della protezione sociale) ed EUROPOP (previsioni di popolazione). Le entrate coprono l'intera protezione sociale, non le sole pensioni: il finanziamento è comune a tutte le prestazioni sociali, non tracciabile per singola prestazione.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt: new Date().toISOString(),
      datasets: SOURCE_DATASETS.map(item => ({ id: item.id, code: item.code, label: item.label, apiUrl: eurostatUrl(item) }))
    },
    coverage: {
      startYear: observedYears.length ? Math.min(...observedYears) : null,
      latestYear: observedYears.length ? Math.max(...observedYears) : null,
      cohortStartYear: cohortObservedYears.length ? Math.min(...cohortObservedYears) : null,
      cohortLatestObservedYear: cohortObservedYears.length ? Math.max(...cohortObservedYears) : null,
      cohortLatestProjectedYear: cohorts.length ? Math.max(...cohorts.map(row => row.year)) : null
    },
    expenditure,
    receipts,
    beneficiaries,
    cohorts
  };
}

async function fetchEurostatCsv(url, attempt = 1) {
  try {
    const response = await fetch(url, {
      headers: { Accept: "*/*", "User-Agent": "come-siamo-messi/0.2" },
      signal: AbortSignal.timeout(20_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} da ${url}`);
    return await response.text();
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolvePromise => setTimeout(resolvePromise, attempt * 800));
    return fetchEurostatCsv(url, attempt + 1);
  }
}

export async function syncPensions({ output = DEFAULT_OUTPUT } = {}) {
  console.log("Lettura di spesa, entrate, beneficiari e demografia pensionistica da Eurostat…");
  const results = await Promise.all(
    SOURCE_DATASETS.map(async item => {
      const text = await fetchEurostatCsv(eurostatUrl(item));
      return [item.id, parseEurostatCsv(text)];
    })
  );
  const snapshot = buildSnapshot(Object.fromEntries(results));

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(
    `Dati pensionistici scritti in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear} (coorti fino al ${snapshot.coverage.cohortLatestProjectedYear}).`
  );
  return snapshot;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncPensions().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
