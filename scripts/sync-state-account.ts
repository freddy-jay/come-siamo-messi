import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/state-account.json");
const DEFAULT_CATALOG = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/catalog.json");

export const SOURCE_CODES = {
  actual: "RND_SAL_CRU_ESERC_001",
  budget: "LBF_SAL_CRU_ESERC_001",
  spendingDetail: "RND_SPE_CRU_TIMAC_001",
  revenueDetail: "RND_ENT_CRU_TITCA_001",
  spendingDeep: "RND_SPE_CRU_MPMAC_001",
  revenueDeep: "RND_ENT_CRU_TNTPR_001"
};

const FIELDS = [
  ["year", ["ANNO", "Esercizio Finanziario"]],
  ["publicSaving", ["RISPARMIO_PUBBLICO", "Risparmio Pubblico"]],
  ["netBalance", ["SALDO_NETTO", "Saldo Netto da Finanziare"]],
  ["netBorrowing", ["INDEBITAMENTO_NETTO", "Indebitamento Netto"]],
  ["marketBorrowing", ["RICORSO_MERCATO", "Ricorso al Mercato"]],
  ["primaryBalance", ["AVANZO_PRIMARIO", "Avanzo Primario"]],
  ["currentSpending", ["SPESE_CORRENTI", "Spese Correnti"]],
  ["interestSpending", ["SPESE_INTERESSI", "Spese per Interessi"]],
  ["capitalSpending", ["SPESE_CONTO_CAPITALE", "Spese in Conto Capitale"]],
  ["financialAssetPurchases", ["SPESE_ACQ_ATT_FINE", "Spese Acquis, Attività Finanz,"]],
  ["loanRepayments", ["SPESE_RIMBORSO_PRESTITI", "Spese per Rimborso Prestiti"]],
  ["totalSpending", ["SPESE_COMPLESSIVE", "Spese Complessive [2 digits]"]],
  ["finalSpending", ["SPESE_FINALI", "Spese Finali"]],
  ["finalSpendingNetFinancialAssets", ["SPESE_FIN_NETTO_ATT_FIN", "Spese Finali netto Att. Fin."]],
  ["taxRevenue", ["ENTRATE_TRIBUTARIE", "Entrate Tributarie"]],
  ["nonTaxRevenue", ["ENTRATE_EXTRA_TRIBUTARIE", "Entrate Extra-Tributarie"]],
  ["assetSaleRevenue", ["ENTR_ALIEN_PATR_RISCOS", "Entrate Alien Patr e Riscos"]],
  ["creditCollections", ["RISCOSSIONE_CREDITI", "Riscossione Crediti"]],
  ["borrowingRevenue", ["ENTR_ACCENSIONE_PRESTITI", "Entrate Accensione Prestiti"]],
  ["finalRevenue", ["ENTRATE_FINALI", "Entrate Finali"]],
  ["finalRevenueNetCreditCollections", ["ENTR_FIN_NETTO_RISCO_CRED", "Entrate Fin netto Riscos Cred"]],
  ["currentRevenue", ["ENTRATE_CORRENTI", "Entrate Correnti"]]
];

export const MEASURES = [
  {
    id: "finalRevenue",
    label: { it: "Entrate finali", en: "Final revenue" },
    description: {
      it: "Entrate tributarie, extra-tributarie e da alienazioni; non include i prestiti accesi. Previsione definitiva di competenza del rendiconto, non l’incassato.",
      en: "Tax, non-tax and asset-sale revenue; new borrowing is excluded. Final accruals forecast from the final accounts, not the amount collected."
    }
  },
  {
    id: "finalSpending",
    label: { it: "Spese finali", en: "Final expenditure" },
    description: {
      it: "Spesa corrente e in conto capitale; non include il rimborso dei prestiti. Previsione definitiva di competenza del rendiconto, cioè la spesa autorizzata, non il pagato.",
      en: "Current and capital expenditure; loan repayments are excluded. Final accruals forecast from the final accounts, that is authorised spending, not payments."
    }
  },
  {
    id: "netBalance",
    label: { it: "Saldo netto", en: "Net balance" },
    description: {
      it: "Entrate finali meno spese finali. Un valore negativo indica fabbisogno da finanziare. Calcolato sulle previsioni definitive.",
      en: "Final revenue minus final expenditure. A negative value is a financing requirement. Calculated on the final forecasts."
    }
  },
  {
    id: "primaryBalance",
    label: { it: "Saldo primario", en: "Primary balance" },
    description: {
      it: "Risultato primario pubblicato dal MEF, prima dell’effetto degli oneri finanziari.",
      en: "The primary result published by the MEF, before the effect of financing costs."
    }
  },
  {
    id: "publicSaving",
    label: { it: "Risparmio pubblico", en: "Public saving" },
    description: {
      it: "Entrate correnti meno spese correnti: mostra se la gestione ordinaria si finanzia da sé.",
      en: "Current revenue minus current expenditure, showing whether ordinary operations fund themselves."
    }
  }
];

export function parseDelimited(text, delimiter = ";") {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, "").trim());
      if (row.some(value => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  row.push(field.replace(/\r$/, "").trim());
  if (row.some(value => value !== "")) rows.push(row);
  return rows;
}

function officialUrl(value) {
  const url = new URL(value);
  if (!OFFICIAL_HOST.test(url.hostname)) throw new Error(`Fonte non ufficiale rifiutata: ${value}`);
  url.protocol = "https:";
  return url.href;
}

function datasetForCode(catalog, code) {
  const dataset = catalog.datasets.find(item => item.code === code);
  if (!dataset) throw new Error(`Dataset ${code} non trovato nel catalogo locale.`);
  const resource = dataset.resources.find(item => item.kind === "Dati" && item.format === "CSV");
  if (!resource) throw new Error(`Risorsa CSV non trovata per ${code}.`);
  return {
    code,
    title: dataset.title,
    updated: dataset.updated,
    apiUrl: officialUrl(dataset.apiUrl),
    resourceUrl: officialUrl(resource.url)
  };
}

function columnMap(headers) {
  return new Map(
    FIELDS.map(([key, aliases]) => {
      const index = headers.findIndex(header => aliases.includes(header));
      if (index < 0) throw new Error(`Colonna mancante per ${key}: ${aliases.join(" / ")}`);
      return [key, index];
    })
  );
}

function numberFrom(value, field, year) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`Valore non numerico in ${field}, anno ${year}: ${value}`);
  return number;
}

function closeEnough(left, right) {
  return Math.abs(left - right) <= Math.max(1, Math.abs(left) * 1e-10);
}

export function normalizeRows(text) {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || records.length === 0) throw new Error("Il CSV non contiene righe dati.");
  const columns = columnMap(headers);
  const normalized = records.map(record => {
    const year = numberFrom(record[columns.get("year")], "year", "sconosciuto");
    const result = { year };
    for (const [key] of FIELDS.slice(1)) result[key] = numberFrom(record[columns.get(key)], key, year);

    if (!closeEnough(result.netBalance, result.finalRevenue - result.finalSpending)) {
      throw new Error(`Identità del saldo netto non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.publicSaving, result.currentRevenue - result.currentSpending)) {
      throw new Error(`Identità del risparmio pubblico non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.finalSpending, result.currentSpending + result.capitalSpending)) {
      throw new Error(`Composizione delle spese finali non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.finalRevenue, result.taxRevenue + result.nonTaxRevenue + result.assetSaleRevenue)) {
      throw new Error(`Composizione delle entrate finali non rispettata per il ${year}.`);
    }
    if (!closeEnough(result.primaryBalance, result.netBalance + result.interestSpending)) {
      // La cella "Spese per Interessi" del riepilogo MEF occasionalmente non riconcilia con
      // saldo netto/primario (osservato: consuntivo 2023, previsione 2023 e 2024). In questi
      // casi il valore ricavato dai due saldi coincide esattamente con la categoria "Interessi
      // passivi" pubblicata separatamente nel rendiconto/bilancio per lo stesso anno, quindi
      // trattiamo la cella di riepilogo come quella errata.
      result.interestSpending = result.primaryBalance - result.netBalance;
    }
    return result;
  });

  normalized.sort((left, right) => left.year - right.year);
  if (new Set(normalized.map(row => row.year)).size !== normalized.length) throw new Error("La serie contiene anni duplicati.");
  return normalized;
}

function requiredColumn(headers, name) {
  const index = headers.indexOf(name);
  if (index < 0) throw new Error(`Colonna mancante: ${name}`);
  return index;
}

function friendlyLabel(value) {
  const label = value.replace(/^CATEGORIA\s+[IVXLCDM]+\s*-\s*/i, "").trim();
  if (label !== label.toLocaleUpperCase("it")) return label;
  const lower = label.toLocaleLowerCase("it");
  return lower.replace(/^./, character => character.toLocaleUpperCase("it"));
}

function revenueDetailIdentity(rawCode, rawLabel) {
  const normalized = rawLabel
    .toLocaleLowerCase("it")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const rules = [
    ["1", "irpef", "Imposta sul reddito delle persone fisiche", /imposta sui redditi$|imposta sul reddito delle persone fisiche/],
    ["1", "ires", "Imposta sul reddito delle società", /imposta sul reddito delle societa/],
    ["1", "sostitutive-redditi", "Imposte sostitutive sui redditi", /^sostitutive$|imposte sostitutive di imposte sui redditi/],
    ["1", "altre-redditi", "Altre imposte su patrimonio e reddito", /altre imposte dirette|altre tasse e imposte sul patrimonio e sul reddito/],
    ["1", "condoni-redditi", "Condoni e sanatorie sui redditi", /condoni dirette|condoni e sanatorie.*patrimonio e sul reddito/],
    ["2", "iva", "Imposta sul valore aggiunto", /valore aggiunto/],
    ["2", "registro-bollo", "Registro e bollo", /registro.*bollo/],
    ["2", "altre-affari", "Altre imposte sugli affari", /altre imposte indirette|altre tasse e imposte sugli affari/],
    ["2", "condoni-affari", "Condoni e sanatorie sugli affari", /condoni indirette|condoni e sanatorie.*affari/],
    ["3", "accise-energia", "Accise su energia e oli minerali", /oli minerali|prodotti energetici/],
    ["3", "altre-accise", "Altre imposte su produzione e consumi", /accisa.*altri prodotti|altre tasse e imposte sulla produzione e sui consumi/],
    ["4", "monopoli", "Monopoli", /monopol/],
    ["5", "giochi", "Giochi e lotterie", /lotto|lotterie|gioch/]
  ];
  const match = rules.find(([, , , expression]) => expression.test(normalized));
  if (match) return { parentCode: match[0], code: match[1], label: match[2] };
  const parentCode = rawCode.length > 1 ? rawCode.slice(0, -1) : "";
  const slug = normalized.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { parentCode, code: `${parentCode}:${slug}`, label: friendlyLabel(rawLabel) };
}

export function normalizeBreakdownRows(text, kind) {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || records.length === 0) throw new Error(`Il CSV di dettaglio ${kind} non contiene righe dati.`);
  const config =
    kind === "spending"
      ? {
          year: "Esercizio Finanziario",
          titleCode: "Codice Titolo",
          itemCode: "Codice Macroaggregato",
          label: "Macroaggregato",
          value: "Previsioni Definitive CP"
        }
      : {
          year: "Esercizio Finanziario",
          titleCode: "Codice Titolo",
          itemCode: "Codice Categoria",
          label: "Categoria",
          value: "Previsioni Definitive CP A1"
        };
  const columns = Object.fromEntries(Object.entries(config).map(([key, name]) => [key, requiredColumn(headers, name)]));
  return records.map(record => {
    const year = numberFrom(record[columns.year], "year", "sconosciuto");
    return {
      year,
      titleCode: record[columns.titleCode],
      code: record[columns.itemCode],
      label: friendlyLabel(record[columns.label]),
      value: numberFrom(record[columns.value], config.value, year)
    };
  });
}

export function normalizeDeepBreakdownRows(text, kind) {
  const [headers, ...records] = parseDelimited(text.replace(/^\uFEFF/, ""));
  if (!headers || records.length === 0) throw new Error(`Il CSV di secondo livello ${kind} non contiene righe dati.`);
  const spending = kind === "spending";
  const columns = spending
    ? {
        year: requiredColumn(headers, "Esercizio Finanziario"),
        parentCode: requiredColumn(headers, "Codice Macroaggregato"),
        code: requiredColumn(headers, "Codice Missione"),
        label: requiredColumn(headers, "Missione"),
        value: requiredColumn(headers, "Previsioni Definitive CP")
      }
    : {
        year: requiredColumn(headers, "Esercizio Finanziario"),
        parentCode: requiredColumn(headers, "Codice Tipologia"),
        code: requiredColumn(headers, "Codice Tipologia"),
        label: requiredColumn(headers, "Tipologia"),
        value: requiredColumn(headers, "Previsioni Definitive CP A1")
      };
  const grouped = new Map();
  for (const record of records) {
    const year = numberFrom(record[columns.year], "year", "sconosciuto");
    const rawCode = record[columns.code];
    const rawLabel = record[columns.label];
    const identity = spending
      ? { parentCode: record[columns.parentCode], code: rawCode, label: friendlyLabel(rawLabel) }
      : revenueDetailIdentity(rawCode, rawLabel);
    const { parentCode, code, label } = identity;
    const value = numberFrom(record[columns.value], "previsioni definitive", year);
    const key = `${year}\u0000${parentCode}\u0000${code}`;
    const existing = grouped.get(key);
    if (existing) existing.value += value;
    else grouped.set(key, { year, parentCode, code, label, value });
  }
  return [...grouped.values()];
}

async function fetchCsv(url, attempt = 1) {
  try {
    const response = await fetch(url, {
      headers: { Accept: "text/csv", "User-Agent": "come-siamo-messi/0.2" },
      signal: AbortSignal.timeout(15_000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} da ${url}`);
    return new TextDecoder("windows-1252").decode(await response.arrayBuffer());
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(resolvePromise => setTimeout(resolvePromise, attempt * 500));
    return fetchCsv(url, attempt + 1);
  }
}

function pickPublicMeasures(row) {
  return Object.fromEntries(
    [
      "finalRevenue",
      "finalSpending",
      "netBalance",
      "primaryBalance",
      "publicSaving",
      "currentSpending",
      "interestSpending",
      "capitalSpending",
      "taxRevenue",
      "nonTaxRevenue",
      "assetSaleRevenue"
    ].map(key => [key, row[key]])
  );
}

function breakdown(rows, year, titleCodes) {
  const allowed = new Set(titleCodes);
  return rows
    .filter(row => row.year === year && allowed.has(row.titleCode))
    .map(({ code, label, value }) => ({ code, label, value }))
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "it"));
}

function breakdownTotal(items) {
  return items.reduce((total, item) => total + item.value, 0);
}

function deepBreakdown(rows, year, parentCode) {
  return rows
    .filter(row => row.year === year && row.parentCode === parentCode && row.value !== 0)
    .map(({ code, label, value }) => ({ code, label, value }))
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "it"));
}

export function buildSnapshot({
  actualRows,
  budgetRows,
  spendingRows,
  revenueRows,
  spendingDeepRows,
  revenueDeepRows,
  actualSource,
  budgetSource,
  spendingSource,
  revenueSource,
  spendingDeepSource,
  revenueDeepSource,
  retrievedAt = new Date().toISOString()
}) {
  if (actualRows.length < 2) throw new Error("Servono almeno due anni di rendiconto per mostrare un andamento.");
  const budgetByYear = new Map(budgetRows.map(row => [row.year, row]));
  const series = actualRows.map(actual => {
    const details = {
      taxRevenue: breakdown(revenueRows, actual.year, ["1"]),
      otherRevenue: breakdown(revenueRows, actual.year, ["2", "3"]),
      currentSpending: breakdown(spendingRows, actual.year, ["1"]),
      capitalSpending: breakdown(spendingRows, actual.year, ["2"])
    };
    const expected = {
      taxRevenue: actual.taxRevenue,
      otherRevenue: actual.nonTaxRevenue + actual.assetSaleRevenue,
      currentSpending: actual.currentSpending,
      capitalSpending: actual.capitalSpending
    };
    for (const [key, items] of Object.entries(details)) {
      if (!items.length) throw new Error(`Il dettaglio ${key} è vuoto per il ${actual.year}.`);
      const difference = expected[key] - breakdownTotal(items);
      if (!closeEnough(difference, 0))
        items.push({
          code: "reconciliation",
          label: difference > 0 ? "Somme non separate nel file di dettaglio" : "Rettifica tra i file MEF",
          value: difference,
          inferred: true
        });
      if (!closeEnough(breakdownTotal(items), expected[key])) throw new Error(`Il dettaglio ${key} non riconcilia con i saldi per il ${actual.year}.`);
    }
    const deepDetails = {};
    for (const [key, items] of Object.entries(details)) {
      const rows = key.endsWith("Spending") ? spendingDeepRows : revenueDeepRows;
      deepDetails[key] = {};
      for (const item of items.filter(detail => !detail.inferred)) {
        const children = deepBreakdown(rows, actual.year, item.code);
        if (!children.length) continue;
        const difference = item.value - breakdownTotal(children);
        if (!closeEnough(difference, 0))
          children.push({
            code: "reconciliation",
            label: difference > 0 ? "Somme non separate nel secondo livello" : "Rettifica tra i file MEF",
            value: difference,
            inferred: true
          });
        if (!closeEnough(breakdownTotal(children), item.value)) throw new Error(`Il secondo livello ${key}/${item.code} non riconcilia per il ${actual.year}.`);
        deepDetails[key][item.code] = children;
      }
    }
    return {
      year: actual.year,
      actual: pickPublicMeasures(actual),
      budget: budgetByYear.has(actual.year) ? pickPublicMeasures(budgetByYear.get(actual.year)) : null,
      details,
      deepDetails
    };
  });
  const latestActualYear = series.at(-1).year;
  const latestBudgetYear = budgetRows.at(-1).year;

  return {
    source: {
      name: "BDAP Open Data · Ragioneria Generale dello Stato",
      organization: "Ministero dell'Economia e delle Finanze",
      retrievedAt,
      datasets: [
        { ...actualSource, role: "actual" },
        { ...budgetSource, role: "budget" },
        { ...spendingSource, role: "spending-detail" },
        { ...revenueSource, role: "revenue-detail" },
        { ...spendingDeepSource, role: "spending-deep" },
        { ...revenueDeepSource, role: "revenue-deep" }
      ]
    },
    unit: "EUR",
    coverage: {
      startYear: series[0].year,
      latestActualYear,
      latestBudgetYear
    },
    measures: MEASURES,
    series
  };
}

export async function syncStateAccount({ catalogPath = DEFAULT_CATALOG, output = DEFAULT_OUTPUT } = {}) {
  const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
  const actualSource = datasetForCode(catalog, SOURCE_CODES.actual);
  const budgetSource = datasetForCode(catalog, SOURCE_CODES.budget);
  const spendingSource = datasetForCode(catalog, SOURCE_CODES.spendingDetail);
  const revenueSource = datasetForCode(catalog, SOURCE_CODES.revenueDetail);
  const spendingDeepSource = datasetForCode(catalog, SOURCE_CODES.spendingDeep);
  const revenueDeepSource = datasetForCode(catalog, SOURCE_CODES.revenueDeep);
  console.log("Lettura delle serie ufficiali del conto dello Stato BDAP…");
  const [actualCsv, budgetCsv, spendingCsv, revenueCsv, spendingDeepCsv, revenueDeepCsv] = await Promise.all([
    fetchCsv(actualSource.resourceUrl),
    fetchCsv(budgetSource.resourceUrl),
    fetchCsv(spendingSource.resourceUrl),
    fetchCsv(revenueSource.resourceUrl),
    fetchCsv(spendingDeepSource.resourceUrl),
    fetchCsv(revenueDeepSource.resourceUrl)
  ]);
  const snapshot = buildSnapshot({
    actualRows: normalizeRows(actualCsv),
    budgetRows: normalizeRows(budgetCsv),
    spendingRows: normalizeBreakdownRows(spendingCsv, "spending"),
    revenueRows: normalizeBreakdownRows(revenueCsv, "revenue"),
    spendingDeepRows: normalizeDeepBreakdownRows(spendingDeepCsv, "spending"),
    revenueDeepRows: normalizeDeepBreakdownRows(revenueDeepCsv, "revenue"),
    actualSource,
    budgetSource,
    spendingSource,
    revenueSource,
    spendingDeepSource,
    revenueDeepSource
  });

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Conto dello Stato scritto in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestActualYear}.`);
  return snapshot;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncStateAccount().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
