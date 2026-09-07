import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDelimited } from "./sync-state-account.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_CATALOG = resolve(ROOT, "public/data/catalog.json");
const DEFAULT_OUTPUT = resolve(ROOT, "public/data/analyses.json");
const DATA_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
const decoder = new TextDecoder("windows-1252");

// Cronologia ufficiale dei governi (Presidenza del Consiglio): la stessa lista e le stesse
// fonti sono riusate da sync-come-va.mjs, così le fasce dei governi coincidono ovunque.
export const GOVERNMENT_SOURCES = [
  "https://presidenza.governo.it/AmministrazioneTrasparente/Organizzazione/CessatiIncarico/index.html",
  "https://presidenza.governo.it/AmministrazioneTrasparente/Organizzazione/OrganiIndirizzoPolitico/index.html"
];
export const GOVERNMENTS = [
  { id: "berlusconi-ii", name: "Berlusconi II", start: "2001-06-11", end: "2005-04-23" },
  { id: "berlusconi-iii", name: "Berlusconi III", start: "2005-04-23", end: "2006-05-17" },
  { id: "prodi-ii", name: "Prodi II", start: "2006-05-17", end: "2008-05-08" },
  { id: "berlusconi-iv", name: "Berlusconi IV", start: "2008-05-08", end: "2011-11-16" },
  { id: "monti", name: "Monti", start: "2011-11-16", end: "2013-04-28" },
  { id: "letta", name: "Letta", start: "2013-04-28", end: "2014-02-22" },
  { id: "renzi", name: "Renzi", start: "2014-02-22", end: "2016-12-12" },
  { id: "gentiloni", name: "Gentiloni", start: "2016-12-12", end: "2018-06-01" },
  { id: "conte-i", name: "Conte I", start: "2018-06-01", end: "2019-09-05" },
  { id: "conte-ii", name: "Conte II", start: "2019-09-05", end: "2021-02-13" },
  { id: "draghi", name: "Draghi", start: "2021-02-13", end: "2022-10-22" },
  { id: "meloni", name: "Meloni", start: "2022-10-22", end: null }
];

function officialDataUrl(value) {
  const url = new URL(value);
  if (!DATA_HOST.test(url.hostname)) throw new Error(`Fonte dati non ufficiale: ${value}`);
  url.protocol = "https:";
  return url.href;
}

function csvResource(dataset) {
  const resource = dataset?.resources.find(item => item.kind === "Dati" && item.format === "CSV");
  if (!resource) throw new Error(`CSV mancante per ${dataset?.title ?? "dataset sconosciuto"}.`);
  return resource;
}

function odataResource(dataset) {
  const resource = dataset?.resources.find(item => item.kind === "Dati" && item.format === "ODATA");
  if (!resource) throw new Error(`OData mancante per ${dataset?.title ?? "dataset sconosciuto"}.`);
  return resource;
}

function sourceRecord(dataset, role) {
  const resource = csvResource(dataset);
  return {
    role,
    code: dataset.code ?? dataset.familyId,
    title: dataset.title,
    apiUrl: officialDataUrl(dataset.apiUrl),
    resourceUrl: officialDataUrl(resource.url),
    updated: dataset.updated
  };
}

async function fetchText(url, attempt = 1) {
  try {
    const response = await fetch(officialDataUrl(url), {
      headers: { Accept: "text/csv", "User-Agent": "come-siamo-messi/0.3" },
      signal: AbortSignal.timeout(180_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
    return decoder.decode(await response.arrayBuffer());
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 800 * attempt));
    return fetchText(url, attempt + 1);
  }
}

async function fetchJson(url, attempt = 1) {
  try {
    const target = new URL(url);
    if (!DATA_HOST.test(target.hostname)) throw new Error(`Fonte JSON non ufficiale: ${url}`);
    target.protocol = "https:";
    const response = await fetch(target, {
      headers: { Accept: "application/json", "User-Agent": "come-siamo-messi/0.3" },
      signal: AbortSignal.timeout(90_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${target}`);
    return response.json();
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolvePromise => setTimeout(resolvePromise, 800 * attempt));
    return fetchJson(url, attempt + 1);
  }
}

async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function table(text) {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || !records.length) throw new Error("CSV privo di righe dati.");
  const columns = Object.fromEntries(headers.map((header, index) => [header, index]));
  return { headers, records, columns };
}

function required(columns, name) {
  const index = columns[name];
  if (!Number.isInteger(index)) throw new Error(`Colonna mancante: ${name}`);
  return index;
}

function numeric(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function yearOf(dataset) {
  return Number(dataset.title.match(/\b(20\d{2})\b/)?.[1] ?? dataset.temporal.years[0]);
}

function datasetsForFamily(catalog, familyId) {
  return catalog.datasets.filter(item => item.familyId === familyId);
}

function sortedYearDatasets(catalog, familyId) {
  return datasetsForFamily(catalog, familyId)
    .map(dataset => ({ dataset, year: yearOf(dataset) }))
    .filter(item => Number.isInteger(item.year))
    .sort((left, right) => left.year - right.year);
}

function aggregateStages(records, columns, names, groupConfig = null) {
  const indexes = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, required(columns, name)]));
  const total = Object.fromEntries(Object.keys(names).map(key => [key, 0]));
  const groups = new Map();
  for (const record of records) {
    for (const key of Object.keys(names)) total[key] += numeric(record[indexes[key]]);
    if (!groupConfig) continue;
    const code = record[required(columns, groupConfig.code)] || "non-classificato";
    const label = record[required(columns, groupConfig.label)] || "Non classificato";
    if (!groups.has(code)) groups.set(code, { code, label, ...Object.fromEntries(Object.keys(names).map(key => [key, 0])) });
    const group = groups.get(code);
    for (const key of Object.keys(names)) group[key] += numeric(record[indexes[key]]);
  }
  return {
    ...total,
    categories: [...groups.values()].sort((left, right) => (right.definitive ?? right.assessed ?? 0) - (left.definitive ?? left.assessed ?? 0))
  };
}

async function syncBudgetAndCollection(catalog, sources) {
  const spending = sortedYearDatasets(catalog, "RND_SPE_ELB_CAP_001");
  const revenue = new Map(sortedYearDatasets(catalog, "RND_ENT_ELB_CAPAR_001").map(item => [item.year, item.dataset]));
  const years = spending.filter(item => revenue.has(item.year));
  console.log(`Analisi previsione/rendiconto e riscossione: ${years[0].year}–${years.at(-1).year}…`);
  return mapLimit(years, 3, async ({ year, dataset: spendingDataset }) => {
    const revenueDataset = revenue.get(year);
    sources.push(sourceRecord(spendingDataset, "budget-execution"), sourceRecord(revenueDataset, "revenue-collection"));
    const [spendingText, revenueText] = await Promise.all([fetchText(csvResource(spendingDataset).url), fetchText(csvResource(revenueDataset).url)]);
    const spendingTable = table(spendingText);
    const revenueTable = table(revenueText);
    const spendingStages = aggregateStages(
      spendingTable.records,
      spendingTable.columns,
      {
        initial: "Previsioni Iniziali CP",
        variations: "Variazioni CP",
        definitive: "Previsioni Definitive CP",
        paidCompetence: "Pagato CP",
        paidResiduals: "Pagato RS"
      },
      { code: "Codice Categoria", label: "Categoria" }
    );
    const collection = aggregateStages(
      revenueTable.records,
      revenueTable.columns,
      {
        initial: "Previsioni Iniziali CP",
        variations: "Variazioni CP",
        definitive: "Previsioni Definitive CP",
        assessed: "Totale CP",
        paidToTreasury: "Versato CP",
        awaitingTransfer: "Rimasto da Versare CP",
        awaitingCollection: "Rimasto da Riscuotere CP"
      },
      { code: "Codice Titolo", label: "Titolo" }
    );
    collection.collected = collection.paidToTreasury + collection.awaitingTransfer;
    for (const category of collection.categories) category.collected = category.paidToTreasury + category.awaitingTransfer;
    return { year, spending: spendingStages, collection };
  });
}

async function syncMonthly(catalog, sources) {
  const datasets = datasetsForFamily(catalog, "PBS_SPE_MXX_MISS_001")
    .map(dataset => {
      const match = dataset.title.match(/(20\d{2})\/(\d{2})/);
      return match ? { dataset, year: Number(match[1]), month: Number(match[2]) } : null;
    })
    .filter(item => item && item.year >= 2024)
    .sort((left, right) => left.year - right.year || left.month - right.month);
  console.log(`Esecuzione mensile: ${datasets.length} pubblicazioni…`);
  const rows = await mapLimit(datasets, 6, async item => {
    sources.push(sourceRecord(item.dataset, "monthly-execution"));
    const { records, columns } = table(await fetchText(csvResource(item.dataset).url));
    const totalIndex = required(columns, "Totale Pagato");
    const codeIndex = required(columns, "Codice Missione");
    const labelIndex = required(columns, "Missione");
    const missions = records
      .map(record => ({
        code: record[codeIndex],
        label: record[labelIndex],
        value: numeric(record[totalIndex])
      }))
      .sort((left, right) => right.value - left.value);
    return { year: item.year, month: item.month, total: missions.reduce((sum, mission) => sum + mission.value, 0), missions };
  });
  const years = [...new Set(rows.map(row => row.year))].map(year => ({ year, months: rows.filter(row => row.year === year) }));
  return {
    years,
    missing: [
      { year: 2016, months: [1] },
      { year: 2021, months: [7] }
    ]
  };
}

function validDate(value) {
  return value && !value.startsWith("9999") && !Number.isNaN(Date.parse(value));
}

function regionCode(dataset) {
  return dataset.code?.match(/REG(\d{2})/)?.[1] ?? null;
}

async function syncWorks(catalog, sources) {
  const families = {
    projects: "MOP_PRG_MON_REGXX_001",
    costs: "MOP_PDC_MON_REGXX_001",
    payments: "MOP_SAL_MON_REGXX_001"
  };
  const byType = Object.fromEntries(
    Object.entries(families).map(([type, family]) => [
      type,
      new Map(
        datasetsForFamily(catalog, family)
          .filter(item => regionCode(item) && regionCode(item) !== "00")
          .map(item => [regionCode(item), item])
      )
    ])
  );
  const codes = [...byType.projects.keys()].filter(code => byType.costs.has(code) && byType.payments.has(code)).sort();
  console.log(`Opere pubbliche: aggregazione di ${codes.length} regioni…`);
  return mapLimit(codes, 4, async code => {
    const datasets = Object.fromEntries(Object.keys(families).map(type => [type, byType[type].get(code)]));
    for (const [type, dataset] of Object.entries(datasets)) sources.push(sourceRecord(dataset, `works-${type}`));
    const [projectText, costText, paymentText] = await Promise.all([
      fetchText(csvResource(datasets.projects).url),
      fetchText(csvResource(datasets.costs).url),
      fetchText(csvResource(datasets.payments).url)
    ]);
    const projectsTable = table(projectText);
    const costsTable = table(costText);
    const paymentsTable = table(paymentText);
    const p = projectsTable.columns;
    const projectMap = new Map();
    const fundingColumns = [
      "Finanziamenti Statali",
      "Finanziamenti Europei",
      "Finanziamenti Enti Territorial",
      "Finanziamenti Privati",
      "Altre fonti di finanziamento"
    ];
    for (const record of projectsTable.records) {
      const key = record[required(p, "Codice Locale Progetto")];
      const funding = fundingColumns.reduce((sum, name) => sum + numeric(record[required(p, name)]), 0);
      projectMap.set(key, {
        key,
        cup: record[required(p, "Codice CUP")],
        title: record[required(p, "Descrizione CUP Integrale")],
        status: record[required(p, "Descrizione Stato CUP")],
        sector: record[required(p, "Settore Interv Inv")] || "Non classificato",
        funding,
        fundingGap: numeric(record[required(p, "Finanziamenti da reperire")]),
        plannedCost: ["Costo Lavori Previsto", "Somme a disposizione Previste", "Oneri Investimento Previsti"].reduce(
          (sum, name) => sum + numeric(record[required(p, name)]),
          0
        ),
        effectiveCost: ["Costo Lavori Effettivo", "Somme a disposizione Effettive", "Oneri Investimento Effettivi"].reduce(
          (sum, name) => sum + numeric(record[required(p, name)]),
          0
        ),
        expectedEnd: record[required(p, "Fine esecuzione prevista")],
        actualEnd: record[required(p, "Fine esecuzione effettiva")],
        realized: 0,
        remaining: 0,
        paid: 0
      });
    }
    const c = costsTable.columns;
    for (const record of costsTable.records) {
      const key = record[required(c, "Codice Locale Progetto")];
      if (!projectMap.has(key)) continue;
      const project = projectMap.get(key);
      project.remaining += numeric(record[required(c, "Importo da Realizzare")]);
      project.realized += numeric(record[required(c, "Importo Realizzato")]);
    }
    const s = paymentsTable.columns;
    for (const record of paymentsTable.records) {
      const key = record[required(s, "Codice Locale Progetto")];
      if (projectMap.has(key)) projectMap.get(key).paid += numeric(record[required(s, "Importo Pagamenti")]);
    }
    const projects = [...projectMap.values()];
    const aggregate = key => projects.reduce((sum, project) => sum + project[key], 0);
    const now = Date.now();
    const delayed = projects.filter(project => validDate(project.expectedEnd) && Date.parse(project.expectedEnd) < now && !validDate(project.actualEnd));
    const sectors = new Map();
    for (const project of projects) {
      if (!sectors.has(project.sector)) sectors.set(project.sector, { label: project.sector, projects: 0, funding: 0 });
      const sector = sectors.get(project.sector);
      sector.projects += 1;
      sector.funding += project.funding;
    }
    const topProjects = [...projects]
      .sort((left, right) => Math.max(right.funding, right.realized + right.remaining) - Math.max(left.funding, left.realized + left.remaining))
      .slice(0, 8)
      .map(project => ({ ...project, progress: project.realized + project.remaining > 0 ? project.realized / (project.realized + project.remaining) : null }));
    console.log(`  Opere regione ${code}: ${projects.length} progetti collegati.`);
    return {
      code,
      label: datasets.projects.title.replace(/^.* - /, ""),
      projectCount: projects.length,
      funding: aggregate("funding"),
      fundingGap: aggregate("fundingGap"),
      plannedCost: aggregate("plannedCost"),
      effectiveCost: aggregate("effectiveCost"),
      realized: aggregate("realized"),
      remaining: aggregate("remaining"),
      paid: aggregate("paid"),
      completedCount: projects.filter(project => validDate(project.actualEnd)).length,
      delayedCount: delayed.length,
      topSectors: [...sectors.values()].sort((left, right) => right.funding - left.funding).slice(0, 6),
      topProjects
    };
  });
}

async function fetchSiopeDecember(dataset, year) {
  const resource = odataResource(dataset);
  const firstUrl = new URL(officialDataUrl(resource.url));
  firstUrl.searchParams.set("$top", "1");
  const first = await fetchJson(firstUrl);
  const sample = first.d.results[0];
  const keys = Object.keys(sample).filter(key => key !== "row_id" && !key.startsWith("__"));
  if (keys.length !== 17) throw new Error(`Schema SIOPE inatteso per ${dataset.title}.`);
  const [provinceCode, provinceShort, province, municipalityCode, entityType, , entityName, , , monthKey, , titleCode, titleLabel, , , population, amount] =
    keys;
  const results = [];
  for (let skip = 0; ; skip += 1000) {
    const url = new URL(officialDataUrl(resource.url));
    url.searchParams.set("$filter", `${monthKey} eq '${year}/12' and ${entityType} eq 'CO'`);
    url.searchParams.set("$top", "1000");
    url.searchParams.set("$skip", String(skip));
    const page = await fetchJson(url);
    results.push(
      ...page.d.results.map(record => ({
        provinceCode: record[provinceCode],
        provinceShort: record[provinceShort],
        province: record[province],
        municipalityCode: record[municipalityCode],
        name: record[entityName],
        titleCode: record[titleCode],
        titleLabel: record[titleLabel],
        population: numeric(record[population]),
        amount: numeric(record[amount])
      }))
    );
    if (page.d.results.length < 1000) break;
  }
  return results;
}

function populationBand(population) {
  if (population < 5_000) return "Meno di 5 mila abitanti";
  if (population < 20_000) return "5–20 mila abitanti";
  if (population < 100_000) return "20–100 mila abitanti";
  return "Oltre 100 mila abitanti";
}

async function syncTerritories(catalog, sources) {
  const year = 2025;
  const datasets = datasetsForFamily(catalog, "RND_SPE_SIO_REGXX_001")
    .filter(item => yearOf(item) === year && regionCode(item))
    .sort((left, right) => regionCode(left).localeCompare(regionCode(right)));
  console.log(`SIOPE comuni ${year}: ${datasets.length} regioni…`);
  const regionalRows = await mapLimit(datasets, 3, async dataset => {
    sources.push(sourceRecord(dataset, "territories"));
    const code = regionCode(dataset);
    const rows = await fetchSiopeDecember(dataset, year);
    console.log(`  SIOPE regione ${code}: ${rows.length} righe di dicembre.`);
    return { code, rows };
  });
  const municipalities = [];
  for (const region of regionalRows) {
    const grouped = new Map();
    for (const row of region.rows) {
      const key = `${row.provinceCode}:${row.municipalityCode}:${row.name}`;
      if (!grouped.has(key))
        grouped.set(key, {
          regionCode: region.code,
          provinceCode: row.provinceCode,
          province: row.province,
          provinceShort: row.provinceShort,
          municipalityCode: row.municipalityCode,
          name: row.name,
          population: row.population,
          total: 0,
          titles: new Map()
        });
      const municipality = grouped.get(key);
      municipality.population = Math.max(municipality.population, row.population);
      municipality.total += row.amount;
      if (!municipality.titles.has(row.titleCode)) municipality.titles.set(row.titleCode, { code: row.titleCode, label: row.titleLabel, value: 0 });
      municipality.titles.get(row.titleCode).value += row.amount;
    }
    for (const municipality of grouped.values()) {
      if (municipality.population <= 0) continue;
      const total = municipality.total;
      municipalities.push({
        regionCode: municipality.regionCode,
        provinceCode: municipality.provinceCode,
        province: municipality.province,
        provinceShort: municipality.provinceShort,
        municipalityCode: municipality.municipalityCode,
        name: municipality.name,
        population: municipality.population,
        total,
        titles: [...municipality.titles.values()].sort((left, right) => right.value - left.value).slice(0, 6),
        perCapita: total / municipality.population,
        band: populationBand(municipality.population)
      });
    }
  }
  for (const band of new Set(municipalities.map(item => item.band))) {
    const peers = municipalities.filter(item => item.band === band).sort((left, right) => left.perCapita - right.perCapita);
    peers.forEach((item, index) => {
      item.percentile = peers.length > 1 ? (index / (peers.length - 1)) * 100 : 50;
    });
  }
  const regions = [...new Set(municipalities.map(item => item.regionCode))].sort();
  const requestedCodes = datasets.map(item => regionCode(item));
  return {
    year,
    municipalities: municipalities.map(({ titles, ...item }) => ({ ...item, titles })),
    regions,
    regionLabels: Object.fromEntries(datasets.map(item => [regionCode(item), item.title.split(" - ")[1]])),
    bands: [...new Set(municipalities.map(item => item.band))],
    coverage: {
      requestedRegions: requestedCodes.length,
      includedRegions: regions.length,
      unavailableRegionCodes: requestedCodes.filter(code => !regions.includes(code))
    }
  };
}

async function syncHealth(catalog, sources) {
  const nationalDatasets = sortedYearDatasets(catalog, "SSN_CCE_NAZ_VOCCN_001");
  const regionalDataset = sortedYearDatasets(catalog, "SSN_CCE_REG_VOCCN_001").at(-1)?.dataset;
  const pharmaDataset = datasetsForFamily(catalog, "SSN_CCE_SFC_REGVA_001").sort((a, b) => String(b.updated).localeCompare(String(a.updated)))[0];
  console.log(`Sanità: ${nationalDatasets.length} esercizi e confronto regionale…`);
  const series = await mapLimit(nationalDatasets, 5, async ({ year, dataset }) => {
    sources.push(sourceRecord(dataset, "health-national"));
    const { records, columns } = table(await fetchText(csvResource(dataset).url));
    const code = required(columns, "Codice Voce Contabile");
    const value = required(columns, "Importo Totale");
    const wanted = new Map(records.map(record => [record[code], numeric(record[value])]));
    const total = wanted.get("BZ9999") ?? 0;
    const personnel = wanted.get("BA2080") ?? 0;
    const services = wanted.get("BA0390") ?? 0;
    const pharmaceuticals = wanted.get("BA0030") ?? 0;
    const depreciation = wanted.get("BA2560") ?? 0;
    return { year, total, personnel, services, pharmaceuticals, depreciation, other: total - personnel - services - pharmaceuticals - depreciation };
  });
  sources.push(sourceRecord(regionalDataset, "health-regional"), sourceRecord(pharmaDataset, "health-pharma"));
  const regionalTable = table(await fetchText(csvResource(regionalDataset).url));
  const rc = regionalTable.columns;
  const regionCodeIndex = required(rc, "Codice Regione");
  const regionLabelIndex = required(rc, "Descrizione Regione");
  const voiceIndex = required(rc, "Codice Voce Contabile");
  const valueIndex = required(rc, "Importo Totale");
  const regional = new Map();
  for (const record of regionalTable.records) {
    const code = record[regionCodeIndex];
    if (!regional.has(code)) regional.set(code, { code, label: record[regionLabelIndex], values: new Map() });
    regional.get(code).values.set(record[voiceIndex], numeric(record[valueIndex]));
  }
  const regions = [...regional.values()]
    .map(region => {
      const total = region.values.get("BZ9999") ?? 0;
      const personnel = region.values.get("BA2080") ?? 0;
      const services = region.values.get("BA0390") ?? 0;
      const pharmaceuticals = region.values.get("BA0030") ?? 0;
      const depreciation = region.values.get("BA2560") ?? 0;
      return {
        code: region.code,
        label: region.label,
        total,
        personnel,
        services,
        pharmaceuticals,
        depreciation,
        other: total - personnel - services - pharmaceuticals - depreciation
      };
    })
    .filter(region => region.total > 0)
    .sort((left, right) => left.label.localeCompare(right.label, "it"));
  const pharmaTable = table(await fetchText(csvResource(pharmaDataset).url));
  const pc = pharmaTable.columns;
  const pharma = pharmaTable.records.map(record => ({
    year: numeric(record[required(pc, "Anno di Riferimento")]),
    regionCode: record[required(pc, "Codice Regione")],
    region: record[required(pc, "Descrizione Regione")],
    value: numeric(record[required(pc, "Importo Totale")])
  }));
  return { series: series.filter(item => item.total > 0), regions, pharma };
}

async function syncEmployment(catalog, sources) {
  const familyIds = [
    "PCA_OCC_DIP_STOR_001",
    "PCA_OCC_DIP_STPT_001",
    "PCA_LVF_DIP_STOR_001",
    "PCA_ASS_STO_CONTR_001",
    "PCA_CES_STO_CONTR_001",
    "PCA_ANZ_DIP_STOR_001"
  ];
  const datasets = Object.fromEntries(familyIds.map(id => [id, datasetsForFamily(catalog, id)[0]]));
  console.log("Pubblico impiego: occupazione, ricambio e anzianità…");
  const texts = await Promise.all(
    familyIds.map(async id => {
      sources.push(sourceRecord(datasets[id], "employment"));
      return fetchText(csvResource(datasets[id]).url);
    })
  );
  const tables = Object.fromEntries(familyIds.map((id, index) => [id, table(texts[index])]));
  const yearly = new Map();
  const ensure = year => {
    if (!yearly.has(year)) yearly.set(year, { year, fullTime: 0, women: 0, men: 0, partTime: 0, flexible: 0, hires: 0, exits: 0, aged55Plus: 0, ageTotal: 0 });
    return yearly.get(year);
  };
  const full = tables.PCA_OCC_DIP_STOR_001;
  const latestContracts = new Map();
  for (const record of full.records) {
    const year = numeric(record[required(full.columns, "Anno Rilevazione")]);
    const row = ensure(year);
    row.women += numeric(record[required(full.columns, "Numero Dipendenti Donne Tempo Pieno")]);
    row.men += numeric(record[required(full.columns, "Numero Dipendenti Uomini Tempo Pieno")]);
    row.fullTime += numeric(record[required(full.columns, "Numero Dipendenti Tempo Pieno")]);
    const contract = record[required(full.columns, "Descrizione Contratto Lavoro")];
    const key = `${year}:${contract}`;
    latestContracts.set(key, (latestContracts.get(key) ?? 0) + numeric(record[required(full.columns, "Numero Dipendenti Tempo Pieno")]));
  }
  const part = tables.PCA_OCC_DIP_STPT_001;
  for (const record of part.records)
    ensure(numeric(record[required(part.columns, "Anno Rilevazione")])).partTime += numeric(record[required(part.columns, "Numero Dipendenti Part Time")]);
  const flexible = tables.PCA_LVF_DIP_STOR_001;
  const flexibleFields = [
    "Numero Dipendenti Tempo Determinato",
    "Numero Dipendenti Formazione Lavoro",
    "Numero Dipendenti Contratto Interinale",
    "Numero Dipendenti Contratto Socialmete Utile"
  ];
  for (const record of flexible.records)
    ensure(numeric(record[required(flexible.columns, "Anno Rilevazione")])).flexible += flexibleFields.reduce(
      (sum, name) => sum + numeric(record[required(flexible.columns, name)]),
      0
    );
  for (const [id, key, womenField, menField] of [
    ["PCA_ASS_STO_CONTR_001", "hires", "Numero Dipendenti Donne Assunte", "Numero Dipendenti Uomini Assunti"],
    ["PCA_CES_STO_CONTR_001", "exits", "Numero Dipendenti Donne Cessate", "Numero Dipendenti Uomini Cessati"]
  ]) {
    const source = tables[id];
    for (const record of source.records)
      ensure(numeric(record[required(source.columns, "Anno Rilevazione")]))[key] +=
        numeric(record[required(source.columns, womenField)]) + numeric(record[required(source.columns, menField)]);
  }
  const ages = tables.PCA_ANZ_DIP_STOR_001;
  for (const record of ages.records) {
    const row = ensure(numeric(record[required(ages.columns, "Anno Rilevazione")]));
    const count = numeric(record[required(ages.columns, "Donne")]) + numeric(record[required(ages.columns, "Uomini")]);
    row.ageTotal += count;
    const label = record[required(ages.columns, "Fascia di Eta'")];
    if (/55|60|65|oltre/i.test(label)) row.aged55Plus += count;
  }
  const series = [...yearly.values()].sort((left, right) => left.year - right.year);
  const latestYear = series.at(-1).year;
  const contracts = [...latestContracts.entries()]
    .filter(([key]) => key.startsWith(`${latestYear}:`))
    .map(([key, value]) => ({ label: key.slice(String(latestYear).length + 1), value }))
    .sort((left, right) => right.value - left.value)
    .slice(0, 8);
  return { series, contracts };
}

async function syncEuropeanFunds(catalog, sources) {
  const datasets = datasetsForFamily(catalog, "UEU_ENT_TXX_QUIET_001")
    .map(dataset => {
      const match = dataset.title.match(/(20\d{2})\/(I{1,3}|IV) Trim/);
      const quarter = match ? { I: 1, II: 2, III: 3, IV: 4 }[match[2]] : null;
      return match ? { dataset, year: Number(match[1]), quarter } : null;
    })
    .filter(Boolean)
    .sort((left, right) => left.year - right.year || left.quarter - right.quarter);
  console.log(`Fondi UE: ${datasets.length} trimestri…`);
  const quarters = await mapLimit(datasets, 6, async item => {
    sources.push(sourceRecord(item.dataset, "eu-funds"));
    const { records, columns } = table(await fetchText(csvResource(item.dataset).url));
    const valueIndex = required(columns, "Importo Accreditato UE");
    const sourceIndex = required(columns, "Descr Estesa Fonte Finanziaria");
    const sourceTotals = new Map();
    let total = 0;
    for (const record of records) {
      const value = numeric(record[valueIndex]);
      total += value;
      const label = record[sourceIndex] || "Non classificato";
      sourceTotals.set(label, (sourceTotals.get(label) ?? 0) + value);
    }
    return {
      year: item.year,
      quarter: item.quarter,
      total,
      sources: [...sourceTotals.entries()].map(([label, value]) => ({ label, value })).sort((left, right) => right.value - left.value)
    };
  });
  const years = [...new Set(quarters.map(item => item.year))].map(year => ({
    year,
    total: quarters.filter(item => item.year === year).reduce((sum, item) => sum + item.total, 0),
    quarters: quarters.filter(item => item.year === year)
  }));
  return { years };
}

function deduplicateSources(sources) {
  const seen = new Set();
  return sources.filter(source => {
    const key = `${source.role}:${source.resourceUrl}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function syncAnalyses({ catalogPath = DEFAULT_CATALOG, output = DEFAULT_OUTPUT } = {}) {
  const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
  const sources = [];
  const budgetCollection = await syncBudgetAndCollection(catalog, sources);
  const monthly = await syncMonthly(catalog, sources);
  const health = await syncHealth(catalog, sources);
  const employment = await syncEmployment(catalog, sources);
  const europeanFunds = await syncEuropeanFunds(catalog, sources);
  const works = await syncWorks(catalog, sources);
  const territories = await syncTerritories(catalog, sources);
  const snapshot = {
    source: {
      name: "BDAP Open Data · Ragioneria Generale dello Stato",
      retrievedAt: new Date().toISOString(),
      datasets: deduplicateSources(sources),
      governments: GOVERNMENT_SOURCES
    },
    budgetExecution: budgetCollection.map(item => ({ year: item.year, ...item.spending })),
    revenueCollection: budgetCollection.map(item => ({ year: item.year, ...item.collection })),
    monthly,
    works,
    territories,
    health,
    employment,
    europeanFunds,
    governments: GOVERNMENTS
  };
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Snapshot analisi scritto in ${output}.`);
  return snapshot;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun)
  syncAnalyses().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
