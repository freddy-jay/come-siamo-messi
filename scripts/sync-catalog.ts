import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const API_ROOT = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action";
export const API_DOCUMENTATION = "https://bdap-opendata.rgs.mef.gov.it/content/api";
const DEFAULT_PAGE_SIZE = 50;
const DEFAULT_CONCURRENCY = 4;
const OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
const REGIONS = [
  "Abruzzo",
  "Basilicata",
  "Calabria",
  "Campania",
  "Emilia-Romagna",
  "Friuli-Venezia Giulia",
  "Lazio",
  "Liguria",
  "Lombardia",
  "Marche",
  "Molise",
  "Piemonte",
  "Puglia",
  "Sardegna",
  "Sicilia",
  "Toscana",
  "Trentino-Alto Adige",
  "Umbria",
  "Valle d'Aosta",
  "Valle D'Aosta",
  "Valle d’Aosta",
  "Veneto",
  "Territorio Nazionale"
];

const themeLabels = {
  "anagrafe-enti-della-pubblica-amministrazione": "Anagrafe enti della PA",
  "bilanci-degli-enti-della-pubblica-amministrazione": "Bilanci degli enti della PA",
  "bilancio-finanziario-dello-stato": "Bilancio finanziario dello Stato",
  "debito-degli-enti-della-pubblica-amministrazione": "Debito degli enti della PA",
  "gestione-delle-spese-dello-stato": "Gestione delle spese dello Stato",
  "gestione-di-cassa-degli-enti-della-pubblica-amministrazione": "Gestione di cassa degli enti della PA",
  "litalia-e-lunione-europea": "Italia e Unione europea",
  "opere-pubbliche": "Opere pubbliche",
  "pubblico-impiego": "Pubblico impiego",
  rendiconto: "Rendiconto",
  sanit: "Sanità",
  tesoreria: "Tesoreria"
};

function plainText(value = "") {
  return String(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTheme(groupName = "") {
  const slug = groupName.replace(/^\d+_/, "");
  return themeLabels[slug] ?? (slug.replaceAll("-", " ").replace(/^./, character => character.toUpperCase()) || "Senza tema");
}

function officialUrl(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!OFFICIAL_HOST.test(url.hostname)) return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}

export function inferContentType(dataset) {
  const haystack = [dataset.title, dataset.notes, dataset.description, ...(dataset.tags ?? []).map(tag => tag.display_name ?? tag.name ?? tag)]
    .join(" ")
    .toLocaleLowerCase("it");
  const theme = dataset.theme ?? normalizeTheme(dataset.groups?.[0]?.name ?? "");
  if (theme === "Anagrafe enti della PA" || /anagrafe enti|unità organizzativa/.test(haystack)) return "Anagrafiche";
  const rules = [
    ["Personale", /personale|pubblico impiego|dipendent|occupazione|assunzion|cessazion|retribuz|stipend/],
    ["Investimenti", /opere pubbliche|pnrr|piano nazionale di ripresa|investiment|cup\b/],
    ["Sanità", /sanità|sanitario|farmaceutic|livelli di assistenza/],
    ["Debito", /debito|prestiti|mutui/],
    ["Europa", /unione europea|\bue\b/],
    ["Tesoreria e cassa", /tesoreria|gestione di cassa|disponibilità liquid|incassi/],
    ["Entrate", /entrate?|proventi?|quietanze? in entrata/],
    ["Saldi", /\bsaldi?\b|risultati differenziali|avanzo|disavanzo/],
    ["Spese", /spese?|pagamenti?|mandati|ordini di pagare/],
    ["Bilanci", /bilanci?|rendiconto|conto economico|stato patrimoniale/]
  ];
  return rules.find(([, expression]) => expression.test(haystack))?.[0] ?? "Altro";
}

function temporalInfo(dataset) {
  const text = `${dataset.title ?? ""} ${dataset.notes ?? ""}`;
  const years = [...new Set(text.match(/(?:19|20)\d{2}/g) ?? [])]
    .map(Number)
    .filter(year => year >= 1900 && year <= 2100)
    .sort((a, b) => a - b);
  const lower = text.toLocaleLowerCase("it");
  let cadence = "Non dichiarata";
  if (/serie storica/.test(lower) || years.length > 1) cadence = "Serie storica";
  else if (/\b(?:19|20)\d{2}\/\d{2}\b|mese contabile|mensil/.test(lower)) cadence = "Mensile";
  else if (years.length === 1 || /esercizio finanziario|annual/.test(lower)) cadence = "Annuale";
  else if (/dati osservati al|al \d{1,2}\/\d{1,2}\/(?:19|20)\d{2}/.test(lower)) cadence = "Fotografia";
  return { years, cadence };
}

function resourceKind(resource) {
  const url = String(resource.url ?? "").toLowerCase();
  const mimetype = String(resource.mimetype ?? "").toLowerCase();
  const name = String(resource.name ?? "").toLocaleLowerCase("it");
  return mimetype.includes("pdf") || /\.(?:pdf|xls|xlsx)(?:$|\?)/.test(url) || /metadat|tracciato|schema/.test(name) ? "Metadati" : "Dati";
}

function resourceFormat(resource) {
  const url = String(resource.url ?? "")
    .split("?")[0]
    .toLowerCase();
  const declared = String(resource.format ?? "").toLowerCase();
  const name = String(resource.name ?? "").toLowerCase();
  for (const format of ["csv", "json", "xml", "xlsx", "xls", "pdf"]) {
    if (url.endsWith(`.${format}`)) return format.toUpperCase();
  }
  if (resource.resource_type === "OData" || /odataproxy/.test(url)) return "ODATA";
  for (const format of ["csv", "json", "xml", "xlsx", "xls", "pdf"]) {
    if (declared === format || new RegExp(`\\.${format}(?:$|\\s)`, "i").test(declared) || name.endsWith(`.${format}`)) {
      return format.toUpperCase();
    }
  }
  return plainText(resource.format) || "ALTRO";
}

export function normalizeStoredResource(resource) {
  return {
    ...resource,
    format: resourceFormat(resource),
    kind: resourceKind(resource)
  };
}

export function normalizeDataset(dataset) {
  const groups = dataset.groups ?? [];
  const group = groups[0]?.name ?? "";
  const resources = (dataset.resources ?? [])
    .map(resource => ({
      name: plainText(resource.name) || "Risorsa senza nome",
      format: resourceFormat(resource),
      kind: resourceKind(resource),
      size: Number(resource.size) || null,
      url: officialUrl(resource.url)
    }))
    .filter(resource => resource.url);
  const description = plainText(dataset.notes ?? dataset.notes_rendered);
  const code = description.match(/\[([^\]]+)]/)?.[1] ?? null;

  return {
    id: dataset.id,
    name: dataset.name,
    title: plainText(dataset.title) || "Dataset senza titolo",
    description,
    code,
    theme: normalizeTheme(group),
    contentType: inferContentType(dataset),
    temporal: temporalInfo(dataset),
    created: dataset.metadata_created ?? null,
    updated: dataset.metadata_modified ?? null,
    frequency: dataset.update_frequency?.value ?? "Sconosciuta",
    tags: (dataset.tags ?? []).map(tag => plainText(tag.display_name ?? tag.name)).filter(Boolean),
    formats: [...new Set(resources.filter(resource => resource.kind === "Dati").map(resource => resource.format))].sort(),
    resources,
    apiUrl: `${API_ROOT}/package_show?id=${encodeURIComponent(dataset.id)}`
  };
}

async function fetchJson(url, { attempt = 1, maxAttempts = 3, timeoutMs = 60_000 } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "come-siamo-messi/0.1" },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} da ${url}`);
    const payload = await response.json();
    if (!payload.success) throw new Error(`Risposta CKAN non riuscita da ${url}`);
    return payload.result;
  } catch (error) {
    if (attempt >= maxAttempts) throw error;
    await new Promise(resolvePromise => setTimeout(resolvePromise, attempt * 1_000));
    return fetchJson(url, { attempt: attempt + 1, maxAttempts, timeoutMs });
  } finally {
    clearTimeout(timeout);
  }
}

async function mapConcurrent(items, concurrency, mapper) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await mapper(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

function buildStats(datasets) {
  const countBy = field =>
    Object.entries(
      datasets.reduce((counts, item) => {
        counts[item[field]] = (counts[item[field]] ?? 0) + 1;
        return counts;
      }, {})
    )
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "it"));

  const formats = {};
  for (const dataset of datasets) {
    for (const format of dataset.formats) formats[format] = (formats[format] ?? 0) + 1;
  }
  return {
    totalDatasets: datasets.length,
    totalResources: datasets.reduce((sum, dataset) => sum + dataset.resources.length, 0),
    themes: countBy("theme"),
    contentTypes: countBy("contentType"),
    formats: Object.entries(formats)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
  };
}

function familyCode(dataset) {
  if (!dataset.code && dataset.title === "Progetti Opere Pubbliche MOP - Totale") return "MOP_PRG_MON_REGXX_001";
  if (dataset.code) {
    return dataset.code
      .toUpperCase()
      .replace(/^20\d{2}_/, "")
      .replace(/_M\d{2}_/g, "_MXX_")
      .replace(/_T\d{2}_/g, "_TXX_")
      .replace(/_REG\d{2}_/g, "_REGXX_");
  }
  return dataset.title
    .toLocaleLowerCase("it")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(?:19|20)\d{2}\b/g, "anno")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function familyTitle(title) {
  const escapedRegions = REGIONS.map(region => region.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return title
    .replace(/^\d{4}(?:\/\d{2}|\/(?:I|II|III|IV)\s*Trim\.?)?\s*-\s*/i, "")
    .replace(new RegExp(`^(?:${escapedRegions})\\s*-\\s*`, "i"), "")
    .replace(new RegExp(`\\s*-\\s*(?:${escapedRegions})$`, "i"), "")
    .replace(/\s+/g, " ")
    .trim();
}

function publicationYear(title) {
  return Number(title.match(/^(?:19|20)\d{2}/)?.[0]) || null;
}

function buildFamilies(datasets) {
  const grouped = new Map();
  for (const dataset of datasets) {
    const id = familyCode(dataset);
    dataset.familyId = id;
    if (!grouped.has(id)) grouped.set(id, []);
    grouped.get(id).push(dataset);
  }
  return [...grouped]
    .map(([id, members]) => {
      const representative = members[0];
      const years = members
        .map(member => publicationYear(member.title))
        .filter(Boolean)
        .sort((a, b) => a - b);
      return {
        id,
        title: familyTitle(representative.title),
        description: representative.description,
        theme: representative.theme,
        contentType: representative.contentType,
        datasetCount: members.length,
        representativeId: representative.id,
        yearStart: years[0] ?? null,
        yearEnd: years.at(-1) ?? null,
        cadences: [...new Set(members.map(member => member.temporal.cadence))],
        formats: [...new Set(members.flatMap(member => member.formats))].sort(),
        tags: [...new Set(members.flatMap(member => member.tags))].slice(0, 20)
      };
    })
    .sort((a, b) => b.datasetCount - a.datasetCount || a.title.localeCompare(b.title, "it"));
}

export function enrichCatalog(catalog) {
  for (const dataset of catalog.datasets) {
    dataset.contentType = inferContentType(dataset);
    dataset.resources = dataset.resources.map(normalizeStoredResource);
    dataset.formats = [...new Set(dataset.resources.filter(resource => resource.kind === "Dati").map(resource => resource.format))].sort();
  }
  catalog.families = buildFamilies(catalog.datasets);
  catalog.stats = { ...buildStats(catalog.datasets), totalFamilies: catalog.families.length };
  if (catalog.quality) catalog.quality.searchableDatasetCount = catalog.datasets.length;
  return catalog;
}

export async function syncCatalog({ pageSize = DEFAULT_PAGE_SIZE, concurrency = DEFAULT_CONCURRENCY, output } = {}) {
  const destination = output ?? resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/catalog.json");
  console.log("Lettura dell'indice ufficiale BDAP…");
  const ids = await fetchJson(`${API_ROOT}/package_list`);
  const starts = Array.from({ length: Math.ceil(ids.length / pageSize) }, (_, index) => index * pageSize);
  let completed = 0;
  const pages = await mapConcurrent(starts, concurrency, async start => {
    const url = `${API_ROOT}/package_search?rows=${pageSize}&start=${start}`;
    const page = await fetchJson(url, { maxAttempts: 5, timeoutMs: 45_000 });
    completed += 1;
    console.log(`Metadati: ${completed}/${starts.length} pagine`);
    return page.results ?? [];
  });
  const unique = new Map(pages.flat().map(dataset => [dataset.id, dataset]));
  if (!unique.size || [...unique.keys()].some(id => !ids.includes(id))) {
    throw new Error("Il risultato della ricerca non è coerente con l'indice CKAN.");
  }
  const unindexedIdentifiers = ids.length - unique.size;

  const datasets = [...unique.values()]
    .map(normalizeDataset)
    .sort((a, b) => Date.parse(b.updated ?? 0) - Date.parse(a.updated ?? 0) || a.title.localeCompare(b.title, "it"));
  const catalog = enrichCatalog({
    source: {
      name: "BDAP Open Data · Ragioneria Generale dello Stato",
      organization: "Ministero dell'Economia e delle Finanze",
      documentationUrl: API_DOCUMENTATION,
      apiUrl: API_ROOT,
      license: "Creative Commons Attribution",
      retrievedAt: new Date().toISOString()
    },
    quality: {
      apiIdentifierCount: ids.length,
      searchableDatasetCount: datasets.length,
      unindexedIdentifiers,
      note: "package_list include identificatori che package_search non restituisce; il portale cataloga l'insieme pubblico ricercabile e rende visibile lo scarto."
    },
    datasets
  });

  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.tmp`;
  await writeFile(temporary, JSON.stringify(catalog));
  await rename(temporary, destination);
  console.log(`Catalogo scritto in ${destination}: ${datasets.length} dataset.`);
  return catalog;
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isDirectRun) {
  syncCatalog().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
