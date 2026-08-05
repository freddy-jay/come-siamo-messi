import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEurostatCsv } from "./sync-households.mjs";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/debt.json");
const EUROSTAT_HOST = /(^|\.)ec\.europa\.eu$/i;

// Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato
// armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito della procedura per
// disavanzi eccessivi (EDP) e delle statistiche finanziarie delle amministrazioni pubbliche.
// La chiave di interrogazione (dopo il codice dataset) è la combinazione di dimensioni SDMX
// verificata per isolare la sola serie annuale italiana. BDAP non contiene lo stock del debito:
// il conto dello Stato copre solo interessi, saldo primario e saldo netto (voci di bilancio).
//
// Attenzione sulla dimensione "maturity": in ESA 2010 Y_LE1/Y_GT1 partizionano il debito per
// scadenza ORIGINARIA (la durata all'emissione), non residua — Y_LE1 + Y_GT1 = TOTAL, ed è la
// definizione europea di breve/lungo termine. Le classi Y1-5…Y_GT30 ripartiscono a loro volta
// Y_GT1. La vita media residua del debito è un'altra misura e questa serie non la contiene:
// leggere questi bucket come "quanto manca al rimborso" sovrastima di molto la durata.
export const SOURCE_DATASETS = [
  { id: "stockEuro", code: "gov_10dd_edpt1", key: "A.MIO_EUR.S13.GD.IT", label: "Debito pubblico, stock a fine anno" },
  { id: "stockGdpShare", code: "gov_10dd_edpt1", key: "A.PC_GDP.S13.GD.IT", label: "Debito pubblico, quota sul PIL" },
  { id: "instrumentSecurities", code: "gov_10dd_ggd", key: "A.GD_F3.S1_S2.S13.TOTAL.MIO_EUR.IT", label: "Debito in titoli (BTP, BOT, CCT e altri titoli)" },
  { id: "instrumentLoans", code: "gov_10dd_ggd", key: "A.GD_F4.S1_S2.S13.TOTAL.MIO_EUR.IT", label: "Debito in prestiti" },
  { id: "instrumentCurrencyDeposits", code: "gov_10dd_ggd", key: "A.GD_F2.S1_S2.S13.TOTAL.MIO_EUR.IT", label: "Debito in valuta e depositi" },
  { id: "holderCentralBank", code: "gov_10dd_ggd", key: "A.GD.S121.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto dalla Banca centrale (Banca d'Italia/Eurosistema)" },
  { id: "holderOtherBanks", code: "gov_10dd_ggd", key: "A.GD.S122_S123.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto da altre istituzioni finanziarie monetarie (banche)" },
  { id: "holderOtherFinancial", code: "gov_10dd_ggd", key: "A.GD.S124-S129.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto da altri intermediari finanziari, assicurazioni e fondi pensione" },
  { id: "holderHouseholdsOther", code: "gov_10dd_ggd", key: "A.GD.S14_S15.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto da famiglie e istituzioni senza scopo di lucro" },
  { id: "holderNonFinancialCorp", code: "gov_10dd_ggd", key: "A.GD.S11.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto da società non finanziarie" },
  { id: "holderRestOfWorld", code: "gov_10dd_ggd", key: "A.GD.S2.S13.TOTAL.MIO_EUR.IT", label: "Debito detenuto dal resto del mondo (investitori esteri)" },
  { id: "maturityUpTo1", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y_LE1.MIO_EUR.IT", label: "Debito emesso con durata originaria fino a 1 anno (breve termine)" },
  { id: "maturity1to5", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y1-5.MIO_EUR.IT", label: "Debito emesso con durata originaria tra 1 e 5 anni" },
  { id: "maturity5to10", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y5-10.MIO_EUR.IT", label: "Debito emesso con durata originaria tra 5 e 10 anni" },
  { id: "maturity10to30", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y10-30.MIO_EUR.IT", label: "Debito emesso con durata originaria tra 10 e 30 anni" },
  { id: "maturityOver30", code: "gov_10dd_ggd", key: "A.GD.S1_S2.S13.Y_GT30.MIO_EUR.IT", label: "Debito emesso con durata originaria oltre 30 anni" }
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
  return [...years].sort((left, right) => left - right).map(year => {
    const row = { year };
    for (const [columnId, byYear] of Object.entries(columns)) {
      if (byYear[year] !== undefined) row[columnId] = byYear[year];
    }
    return row;
  });
}

export function buildSnapshot(seriesByMeasure) {
  const stock = mergeYearRows({
    euro: seriesToRows(toEuro(seriesByMeasure.stockEuro), "value"),
    gdpShare: seriesToRows(seriesByMeasure.stockGdpShare, "value")
  });
  const instruments = mergeYearRows({
    securities: seriesToRows(toEuro(seriesByMeasure.instrumentSecurities), "value"),
    loans: seriesToRows(toEuro(seriesByMeasure.instrumentLoans), "value"),
    currencyDeposits: seriesToRows(toEuro(seriesByMeasure.instrumentCurrencyDeposits), "value")
  });
  const holders = mergeYearRows({
    centralBank: seriesToRows(toEuro(seriesByMeasure.holderCentralBank), "value"),
    otherBanks: seriesToRows(toEuro(seriesByMeasure.holderOtherBanks), "value"),
    otherFinancial: seriesToRows(toEuro(seriesByMeasure.holderOtherFinancial), "value"),
    householdsOther: seriesToRows(toEuro(seriesByMeasure.holderHouseholdsOther), "value"),
    nonFinancialCorp: seriesToRows(toEuro(seriesByMeasure.holderNonFinancialCorp), "value"),
    restOfWorld: seriesToRows(toEuro(seriesByMeasure.holderRestOfWorld), "value")
  });
  const maturity = mergeYearRows({
    upTo1: seriesToRows(toEuro(seriesByMeasure.maturityUpTo1), "value"),
    y1to5: seriesToRows(toEuro(seriesByMeasure.maturity1to5), "value"),
    y5to10: seriesToRows(toEuro(seriesByMeasure.maturity5to10), "value"),
    y10to30: seriesToRows(toEuro(seriesByMeasure.maturity10to30), "value"),
    over30: seriesToRows(toEuro(seriesByMeasure.maturityOver30), "value")
  });
  const stockYears = stock.map(row => row.year);
  const compositionYears = [...instruments, ...holders, ...maturity].map(row => row.year);

  return {
    source: {
      label: "Eurostat — stock, composizione per strumento, detentore e scadenza del debito pubblico italiano",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito della procedura per i disavanzi eccessivi (EDP) e delle statistiche finanziarie delle amministrazioni pubbliche. Il conto dello Stato (BDAP) copre solo interessi, saldo primario e saldo netto: non contiene lo stock del debito né la sua composizione.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt: new Date().toISOString(),
      datasets: SOURCE_DATASETS.map(item => ({ id: item.id, code: item.code, label: item.label, apiUrl: eurostatUrl(item) }))
    },
    coverage: {
      startYear: stockYears.length ? Math.min(...stockYears) : null,
      latestYear: stockYears.length ? Math.max(...stockYears) : null,
      compositionStartYear: compositionYears.length ? Math.min(...compositionYears) : null,
      compositionLatestYear: compositionYears.length ? Math.max(...compositionYears) : null
    },
    stock,
    instruments,
    holders,
    maturity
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

export async function syncDebt({ output = DEFAULT_OUTPUT } = {}) {
  console.log("Lettura di stock, composizione e scadenze del debito pubblico da Eurostat…");
  const results = await Promise.all(SOURCE_DATASETS.map(async item => {
    const text = await fetchEurostatCsv(eurostatUrl(item));
    return [item.id, parseEurostatCsv(text)];
  }));
  const snapshot = buildSnapshot(Object.fromEntries(results));

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Dati sul debito pubblico scritti in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear} (composizione dal ${snapshot.coverage.compositionStartYear}).`);
  return snapshot;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncDebt().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
