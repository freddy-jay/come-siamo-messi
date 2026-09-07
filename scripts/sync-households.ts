import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/households.json");

// Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in
// formato armonizzato, i dati che l'Italia trasmette tramite ISTAT nell'ambito di
// EU-SILC (reddito e condizioni di vita) e della Rilevazione europea sulle forze di
// lavoro. La chiave di interrogazione (dopo il codice dataset) è la combinazione di
// dimensioni SDMX verificata per isolare la sola serie annuale italiana.
export const SOURCE_DATASETS = [
  {
    id: "gini",
    code: "ilc_di12",
    key: "A.TOTAL.GINI_HND.IT",
    label: "Coefficiente di Gini del reddito disponibile equivalente"
  },
  {
    id: "povertyOrExclusion",
    code: "ilc_peps01",
    key: "A.PC.TOTAL.T.IT",
    label: "Popolazione a rischio di povertà o esclusione sociale (AROPE), definizione fino al 2020"
  },
  {
    id: "povertyOrExclusionNew",
    code: "ilc_peps01n",
    key: "A.PC.TOTAL.T.IT",
    label: "Popolazione a rischio di povertà o esclusione sociale (AROPE), nuova definizione dal 2021"
  },
  {
    id: "employmentRate",
    code: "lfsa_ergan",
    key: "A.PC.T.Y15-64.TOTAL.IT",
    label: "Tasso di occupazione, 15-64 anni"
  },
  {
    id: "unemploymentRate",
    code: "une_rt_a",
    key: "A.Y15-74.PC_ACT.T.IT",
    label: "Tasso di disoccupazione, 15-74 anni"
  },
  // Il "sovraccarico dei costi abitativi" di Eurostat: quota di persone in famiglie
  // dove la casa costa più del 40% del reddito disponibile. Lo stesso indicatore,
  // ripartito per titolo di godimento dell'abitazione, alimenta la scena "il primo
  // gradino" della pagina sulla ricchezza: chi è in affitto a prezzo di mercato
  // fatica molto più spesso di chi una casa la possiede già.
  {
    id: "housingCostTotal",
    code: "ilc_lvho07c",
    key: "A.PC.TOTAL.IT",
    label: "Sovraccarico dei costi abitativi, totale popolazione"
  },
  {
    id: "housingCostRentMarket",
    code: "ilc_lvho07c",
    key: "A.PC.RENT_MKT.IT",
    label: "Sovraccarico dei costi abitativi, affittuari a prezzo di mercato"
  },
  {
    id: "housingCostRentReduced",
    code: "ilc_lvho07c",
    key: "A.PC.RENT_FR.IT",
    label: "Sovraccarico dei costi abitativi, affittuari a canone ridotto o gratuito"
  },
  {
    id: "housingCostOwnerMortgage",
    code: "ilc_lvho07c",
    key: "A.PC.OWN_L.IT",
    label: "Sovraccarico dei costi abitativi, proprietari con mutuo"
  },
  {
    id: "housingCostOwnerOutright",
    code: "ilc_lvho07c",
    key: "A.PC.OWN_NL.IT",
    label: "Sovraccarico dei costi abitativi, proprietari senza mutuo"
  }
];

export const MEASURES = [
  {
    id: "gini",
    unit: "index",
    label: { it: "Disuguaglianza del reddito", en: "Income inequality" },
    description: {
      it: "Coefficiente di Gini del reddito disponibile equivalente delle famiglie, da 0 (redditi identici per tutti) a 100 (un solo percettore).",
      en: "Gini coefficient of equivalised disposable household income, from 0 (identical incomes) to 100 (maximum concentration)."
    }
  },
  {
    id: "povertyOrExclusion",
    unit: "percent",
    label: { it: "Rischio di povertà o esclusione sociale", en: "At risk of poverty or social exclusion" },
    description: {
      it: "Quota di popolazione a rischio di povertà, in grave deprivazione materiale o in famiglie a bassissima intensità di lavoro: l’indicatore europeo di riferimento, più ampio della sola soglia di povertà relativa. Eurostat ha cambiato definizione nel 2021: uniamo la serie precedente (ilc_peps01) e quella nuova (ilc_peps01n), segnalando l’anno di passaggio come interruzione di serie.",
      en: "Share of the population at risk of poverty, severely materially deprived, or living in very low work-intensity households: the EU's headline social-inclusion indicator. Eurostat redefined the indicator in 2021: we splice the legacy series (ilc_peps01) with the new one (ilc_peps01n), flagging the transition year as a series break."
    }
  },
  {
    id: "employmentRate",
    unit: "percent",
    label: { it: "Tasso di occupazione", en: "Employment rate" },
    description: {
      it: "Quota di popolazione tra 15 e 64 anni che lavora.",
      en: "Share of the population aged 15-64 who are employed."
    }
  },
  {
    id: "unemploymentRate",
    unit: "percent",
    label: { it: "Tasso di disoccupazione", en: "Unemployment rate" },
    description: {
      it: "Quota di forza lavoro tra 15 e 74 anni in cerca di occupazione.",
      en: "Share of the labour force aged 15-74 who are unemployed and looking for work."
    }
  },
  {
    id: "housingCostTotal",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: tutti", en: "Housing cost overburden: total population" },
    description: {
      it: "Quota di persone che vivono in famiglie dove i costi dell’abitazione (affitto o mutuo, utenze, manutenzione) superano il 40% del reddito disponibile: la soglia che Eurostat chiama “sovraccarico dei costi abitativi”.",
      en: 'Share of people living in households whose housing costs (rent or mortgage, utilities, maintenance) exceed 40% of disposable income: Eurostat\'s "housing cost overburden" threshold.'
    }
  },
  {
    id: "housingCostRentMarket",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: affitto a prezzo di mercato", en: "Housing cost overburden: market-price tenants" },
    description: {
      it: "Quota di persone in affitto a prezzo di mercato con costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of people renting at market price whose housing costs exceed 40% of disposable income."
    }
  },
  {
    id: "housingCostRentReduced",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: affitto ridotto o gratuito", en: "Housing cost overburden: reduced or free rent" },
    description: {
      it: "Quota di persone in affitto a canone ridotto o in alloggio gratuito (case popolari, comodato) con costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of people in reduced-rent or free housing whose housing costs exceed 40% of disposable income."
    }
  },
  {
    id: "housingCostOwnerMortgage",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: proprietari con mutuo", en: "Housing cost overburden: owners with mortgage" },
    description: {
      it: "Quota di persone proprietarie della casa in cui vivono, con un mutuo ancora in corso, e costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of owner-occupiers with an outstanding mortgage whose housing costs exceed 40% of disposable income."
    }
  },
  {
    id: "housingCostOwnerOutright",
    unit: "percent",
    label: { it: "Casa oltre il 40% del reddito: proprietari senza mutuo", en: "Housing cost overburden: outright owners" },
    description: {
      it: "Quota di persone proprietarie della casa in cui vivono, senza mutuo, e costi dell’abitazione oltre il 40% del reddito disponibile.",
      en: "Share of outright owner-occupiers whose housing costs exceed 40% of disposable income."
    }
  }
];

function eurostatUrl({ code, key }) {
  return `https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/${code}/${key}?format=SDMX-CSV`;
}

export function parseEurostatCsv(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0].split(",").map(cell => cell.trim());
  const timeIndex = header.indexOf("TIME_PERIOD");
  const valueIndex = header.indexOf("OBS_VALUE");
  const flagIndex = header.indexOf("OBS_FLAG");
  if (timeIndex === -1 || valueIndex === -1) throw new Error("Formato SDMX-CSV inatteso: colonne TIME_PERIOD/OBS_VALUE mancanti");
  return lines
    .slice(1)
    .map(line => {
      const cells = line.split(",");
      const year = Number.parseInt(cells[timeIndex], 10);
      const rawValue = cells[valueIndex];
      const value = rawValue === undefined || rawValue === "" ? null : Number.parseFloat(rawValue);
      const flag = flagIndex === -1 ? null : cells[flagIndex] || null;
      return { year, value: Number.isFinite(value) ? value : null, flag };
    })
    .filter(item => Number.isFinite(item.year) && item.value !== null);
}

export function spliceAtBreak(legacyRows, newRows, breakYear) {
  const legacy = legacyRows.filter(row => row.year < breakYear);
  const modern = newRows.filter(row => row.year >= breakYear);
  const transition = modern.find(row => row.year === breakYear);
  if (transition && !transition.flag) transition.flag = "b";
  return [...legacy, ...modern].sort((left, right) => left.year - right.year);
}

export function mergeSeries(seriesByMeasure) {
  const years = new Set();
  for (const rows of Object.values(seriesByMeasure)) for (const row of rows) years.add(row.year);
  return [...years]
    .sort((left, right) => left - right)
    .map(year => {
      const row = { year };
      const flags = {};
      for (const [measureId, rows] of Object.entries(seriesByMeasure)) {
        const match = rows.find(item => item.year === year);
        if (!match) continue;
        row[measureId] = match.value;
        if (match.flag) flags[measureId] = match.flag;
      }
      if (Object.keys(flags).length) row.flags = flags;
      return row;
    });
}

export function buildSnapshot(seriesByMeasure) {
  const series = mergeSeries(seriesByMeasure);
  return {
    source: {
      label: "Eurostat · indicatori su reddito, povertà, casa e lavoro per l’Italia",
      note: "Serie esterna dichiarata: non proviene da BDAP. Eurostat raccoglie e pubblica, in formato armonizzato, i dati che l’Italia trasmette tramite ISTAT nell’ambito di EU-SILC e della Rilevazione europea sulle forze di lavoro.",
      url: "https://ec.europa.eu/eurostat/databrowser/",
      retrievedAt: new Date().toISOString(),
      datasets: SOURCE_DATASETS.map(item => ({ id: item.id, code: item.code, label: item.label, apiUrl: eurostatUrl(item) }))
    },
    measures: MEASURES,
    coverage: { startYear: series[0]?.year ?? null, latestYear: series.at(-1)?.year ?? null },
    series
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

export async function syncHouseholds({ output = DEFAULT_OUTPUT } = {}) {
  console.log("Lettura degli indicatori Eurostat su reddito, povertà e lavoro…");
  const results = await Promise.all(
    SOURCE_DATASETS.map(async item => {
      const text = await fetchEurostatCsv(eurostatUrl(item));
      return [item.id, parseEurostatCsv(text)];
    })
  );
  const seriesByMeasure = Object.fromEntries(results);
  seriesByMeasure.povertyOrExclusion = spliceAtBreak(seriesByMeasure.povertyOrExclusion, seriesByMeasure.povertyOrExclusionNew, 2021);
  delete seriesByMeasure.povertyOrExclusionNew;
  const snapshot = buildSnapshot(seriesByMeasure);

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Indicatori scritti in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear}.`);
  return snapshot;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncHouseholds().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
