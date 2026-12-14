// Legge l'indice ufficiale BDAP (CKAN), normalizza i metadati di ogni pubblicazione e
// scrive public/data/catalog.json. Quello che l'API restituisce è un JSON qualunque:
// entra come unknown, passa da una guardia al confine (parseIdentifiers,
// parseSearchResults) e solo dopo diventa un record tipizzato. I collegamenti sopravvivono
// solo se stanno su un host ufficiale MEF (OFFICIAL_HOST) e lo snapshot si scrive su un
// file temporaneo poi rinominato, così non è mai a metà.
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  CatalogCount,
  CatalogDataset,
  CatalogFamily,
  CatalogIndexSnapshot,
  CatalogResource,
  CatalogSnapshot,
  CatalogSource,
  CatalogStats,
  CatalogTemporal
} from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
// Il download da BDAP (tentativi, corpi d'errore con stato 200, esecuzione in parallelo) sta
// in scripts/bdap-fetch.ts, comune a tutti gli script BDAP.
import { exitOnFailure, fetchBdapJson, mapLimit, type BdapFetchOptions } from "./bdap-fetch.ts";
// Le guardie sul JSON non fidato stanno in scripts/guards.ts: una sola versione per CKAN,
// Eurostat e i CSV, così una stretta vale per tutti gli script insieme.
import { isRecord, isUnknownArray } from "./guards.ts";

export const API_ROOT = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action";
export const API_DOCUMENTATION = "https://bdap-opendata.rgs.mef.gov.it/content/api";
const DEFAULT_PAGE_SIZE = 50;
const DEFAULT_CONCURRENCY = 4;
// Le pagine di package_search sono la parte fragile dello scaricamento. Il 30 settembre 2026 quasi
// metà delle richieste (57 su 133) è rimasta appesa oltre i 45 secondi del vecchio timeout mentre le
// altre rispondevano in 7; una lasciata attendere è tornata con 502 dopo 200 secondi. Succedeva con
// 1 richiesta alla volta come con 4 e con 10 righe per pagina come con 50, quindi ridurre il
// parallelismo non serve. Un timeout corto e molti tentativi non costano niente quando BDAP è sano e
// tengono in piedi lo scaricamento quando non lo è: ogni tentativo appeso costa 30 secondi, non 200.
const PAGE_FETCH = { timeoutMs: 30_000, maxAttempts: 10, maxDelayMs: 30_000 } as const;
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
] as const;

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
} as const;

type ThemeSlug = keyof typeof themeLabels;

// ---------------------------------------------------------------------------
// Le forme al confine: quello che arriva da CKAN e quello che il portale scrive
// ---------------------------------------------------------------------------

// I campi CKAN sono spesso null invece che assenti: i tipi lo dicono, così i ?? e i
// String() che il codice aveva già restano necessari e si comportano come prima.
export interface CkanTag {
  readonly display_name?: string | null;
  readonly name?: string | null;
}

export interface CkanGroup {
  readonly name?: string | null;
}

export interface CkanResource {
  readonly url?: string | null;
  readonly name?: string | null;
  readonly format?: string | null;
  readonly mimetype?: string | null;
  readonly resource_type?: string | null;
  readonly size?: string | number | null;
}

// Un record dell'API CKAN: si leggono i campi che servono, gli altri passano senza tipo.
export interface CkanDataset {
  readonly [field: string]: unknown;
  readonly id: string;
  readonly name?: string | null;
  readonly title?: string | null;
  readonly notes?: string | null;
  readonly notes_rendered?: string | null;
  readonly description?: string | null;
  readonly metadata_created?: string | null;
  readonly metadata_modified?: string | null;
  readonly update_frequency?: { readonly value?: string | null } | null;
  readonly tags?: readonly CkanTag[] | null;
  readonly groups?: readonly CkanGroup[] | null;
  readonly resources?: readonly CkanResource[] | null;
}

// Il minimo che serve per inferire il tipo di contenuto: lo soddisfano sia il record CKAN
// grezzo sia una pubblicazione già normalizzata (che ha theme e tags come stringhe).
export interface ContentTypeInput {
  readonly title?: string | null;
  readonly notes?: string | null;
  readonly description?: string | null;
  readonly theme?: string | null;
  readonly tags?: readonly (string | CkanTag)[] | null;
  readonly groups?: readonly CkanGroup[] | null;
}

export interface TemporalInput {
  readonly title?: string | null;
  readonly notes?: string | null;
}

// Una risorsa mentre viene costruita: url è ancora nullo finché non si scartano i
// collegamenti fuori dagli host ufficiali.
interface DraftResource {
  readonly name: string;
  readonly format: string;
  readonly kind: string;
  readonly size: number | null;
  readonly url: string | null;
}

// Una pubblicazione del catalogo mentre viene costruita: i campi che l'arricchimento
// riscrive sono mutabili, gli altri no. È la stessa forma di CatalogDataset
// (src/site/types.ts); l'unica differenza è familyId, che arriva solo dal
// raggruppamento e quindi manca finché buildFamilies non è passato.
export interface CatalogDatasetDraft extends Omit<CatalogDataset, "contentType" | "formats" | "resources" | "familyId"> {
  contentType: string;
  formats: readonly string[];
  resources: readonly CatalogResource[];
  familyId?: string;
}

interface CatalogQualityDraft {
  readonly apiIdentifierCount: number;
  searchableDatasetCount: number;
  readonly unindexedIdentifiers: number;
  readonly note: string;
}

// Quello che enrichCatalog accetta: il catalogo appena costruito qui (senza famiglie né
// statistiche) e anche il catalogo già pubblicato che enrich-catalog.ts rilegge dal disco.
export interface EnrichableCatalog {
  readonly source?: CatalogSource;
  quality?: CatalogQualityDraft;
  readonly datasets: readonly CatalogDatasetDraft[];
  families?: readonly CatalogFamily[];
  stats?: CatalogStats;
}

// Lo stesso oggetto dopo l'arricchimento: famiglie e statistiche ci sono di sicuro.
export interface EnrichedCatalog extends EnrichableCatalog {
  readonly families: readonly CatalogFamily[];
  readonly stats: CatalogStats;
}

export interface SyncCatalogOptions {
  readonly pageSize?: number;
  readonly concurrency?: number;
  readonly output?: string;
  // Rete, tentativi e attese del download: i test li sostituiscono per non toccare BDAP.
  readonly fetchOptions?: BdapFetchOptions;
}

// Chi legge il campo result della risposta CKAN e lo trasforma nella forma attesa.
type CkanParser<T> = (value: unknown, url: string) => T;

// ---------------------------------------------------------------------------
// Normalizzazione dei metadati
// ---------------------------------------------------------------------------

function isCkanDataset(value: unknown): value is CkanDataset {
  return isRecord(value) && typeof value["id"] === "string";
}

function isThemeSlug(slug: string): slug is ThemeSlug {
  return slug in themeLabels;
}

function plainText(value: string | null | undefined = "") {
  return String(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTheme(groupName = ""): string {
  const slug = groupName.replace(/^\d+_/, "");
  if (isThemeSlug(slug)) return themeLabels[slug];
  return slug.replaceAll("-", " ").replace(/^./, character => character.toUpperCase()) || "Senza tema";
}

// Un'etichetta CKAN arriva come oggetto (display_name/name) dall'API e come stringa da una
// pubblicazione già normalizzata.
function tagLabel(tag: string | CkanTag): string {
  if (typeof tag === "string") return tag;
  return tag.display_name ?? tag.name ?? "";
}

function officialUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    // Solo http e https: assegnare "https:" a un indirizzo javascript: o data: non cambia lo schema
    // (la specifica URL lo vieta), e javascript://bdap-opendata.rgs.mef.gov.it/%0a… passerebbe il
    // controllo dell'host per finire in un href del catalogo.
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !OFFICIAL_HOST.test(url.hostname)) return null;
    url.protocol = "https:";
    return url.href;
  } catch {
    return null;
  }
}

export function inferContentType(dataset: ContentTypeInput): string {
  const haystack = [dataset.title, dataset.notes, dataset.description, ...(dataset.tags ?? []).map(tagLabel)].join(" ").toLocaleLowerCase("it");
  const theme = dataset.theme ?? normalizeTheme(dataset.groups?.[0]?.name ?? "");
  if (theme === "Anagrafe enti della PA" || /anagrafe enti|unità organizzativa/.test(haystack)) return "Anagrafiche";
  const rules: readonly (readonly [string, RegExp])[] = [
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

function temporalInfo(dataset: TemporalInput): CatalogTemporal {
  const text = `${dataset.title ?? ""} ${dataset.notes ?? ""}`;
  const years = [...new Set(text.match(/(?:19|20)\d{2}/g) ?? [])]
    .map(Number)
    .filter(year => year >= 1900 && year <= 2100)
    .sort((a, b) => a - b);
  const lower = text.toLocaleLowerCase("it");
  let cadence = "Non dichiarata";
  if (lower.includes("serie storica") || years.length > 1) cadence = "Serie storica";
  else if (/\b(?:19|20)\d{2}\/\d{2}\b|mese contabile|mensil/.test(lower)) cadence = "Mensile";
  else if (years.length === 1 || /esercizio finanziario|annual/.test(lower)) cadence = "Annuale";
  else if (/dati osservati al|al \d{1,2}\/\d{1,2}\/(?:19|20)\d{2}/.test(lower)) cadence = "Fotografia";
  return { years, cadence };
}

function resourceKind(resource: CkanResource): string {
  const url = (resource.url ?? "").toLowerCase();
  const mimetype = (resource.mimetype ?? "").toLowerCase();
  const name = (resource.name ?? "").toLocaleLowerCase("it");
  return mimetype.includes("pdf") || /\.(?:pdf|xls|xlsx)(?:$|\?)/.test(url) || /metadat|tracciato|schema/.test(name) ? "Metadati" : "Dati";
}

function resourceFormat(resource: CkanResource): string {
  const url = (resource.url ?? "").split("?")[0]?.toLowerCase() ?? "";
  const declared = (resource.format ?? "").toLowerCase();
  const name = (resource.name ?? "").toLowerCase();
  for (const format of ["csv", "json", "xml", "xlsx", "xls", "pdf"]) {
    if (url.endsWith(`.${format}`)) return format.toUpperCase();
  }
  if (resource.resource_type === "OData" || url.includes("odataproxy")) return "ODATA";
  for (const format of ["csv", "json", "xml", "xlsx", "xls", "pdf"]) {
    if (declared === format || new RegExp(`\\.${format}(?:$|\\s)`, "i").test(declared) || name.endsWith(`.${format}`)) {
      return format.toUpperCase();
    }
  }
  return plainText(resource.format) || "ALTRO";
}

export function normalizeStoredResource(resource: CatalogResource): CatalogResource {
  return {
    ...resource,
    format: resourceFormat(resource),
    kind: resourceKind(resource)
  };
}

// Un record CKAN senza slug o senza date non è un dato parziale: è un record malformato,
// e il catalogo lo pubblicherebbe scrivendo "null" al posto del valore. Ci si ferma qui.
function requireText(value: string | null | undefined, field: string, id: string): string {
  if (value === null || value === undefined || value === "") throw new SnapshotShapeError(API_ROOT, `Il record CKAN ${id} non dichiara ${field}`);
  return value;
}

export function normalizeDataset(dataset: CkanDataset): CatalogDatasetDraft {
  const groups = dataset.groups ?? [];
  const group = groups[0]?.name ?? "";
  const resources = (dataset.resources ?? [])
    .map((resource): DraftResource => ({
      name: plainText(resource.name) || "Risorsa senza nome",
      format: resourceFormat(resource),
      kind: resourceKind(resource),
      size: Number(resource.size) || null,
      url: officialUrl(resource.url)
    }))
    .filter((resource): resource is CatalogResource => resource.url !== null);
  const description = plainText(dataset.notes ?? dataset.notes_rendered);
  const code = /\[([^\]]+)]/.exec(description)?.[1] ?? null;

  return {
    id: dataset.id,
    name: requireText(dataset.name, "un nome", dataset.id),
    title: plainText(dataset.title) || "Dataset senza titolo",
    description,
    code,
    theme: normalizeTheme(group),
    contentType: inferContentType(dataset),
    temporal: temporalInfo(dataset),
    created: requireText(dataset.metadata_created, "la data di creazione", dataset.id),
    updated: requireText(dataset.metadata_modified, "la data di aggiornamento", dataset.id),
    frequency: dataset.update_frequency?.value ?? "Sconosciuta",
    tags: (dataset.tags ?? []).map(tag => plainText(tag.display_name ?? tag.name)).filter(Boolean),
    formats: [...new Set(resources.filter(resource => resource.kind === "Dati").map(resource => resource.format))].sort(),
    resources,
    apiUrl: `${API_ROOT}/package_show?id=${encodeURIComponent(dataset.id)}`
  };
}

// ---------------------------------------------------------------------------
// Il confine con l'API CKAN
// ---------------------------------------------------------------------------

// package_list restituisce l'elenco degli identificatori: anche quelli dei dataset che BDAP ha
// reso privati, che package_search (anonimo) non restituisce e package_show invece sì.
function parseIdentifiers(value: unknown, url: string): readonly string[] {
  if (!isUnknownArray(value)) throw new SnapshotShapeError(url, `L'indice CKAN letto da ${url} non e' un elenco.`);
  const identifiers = value.filter((item): item is string => typeof item === "string");
  if (identifiers.length !== value.length) throw new SnapshotShapeError(url, `L'indice CKAN letto da ${url} contiene identificatori non testuali.`);
  return identifiers;
}

// package_search restituisce una pagina con i record dentro results: quando la pagina è
// vuota il campo manca, e vale come elenco vuoto.
function parseSearchResults(value: unknown, url: string): readonly CkanDataset[] {
  if (!isRecord(value)) throw new SnapshotShapeError(url, `La pagina di ricerca letta da ${url} non e' un oggetto.`);
  const results = value["results"];
  if (results === null || results === undefined) return [];
  if (!isUnknownArray(results)) throw new SnapshotShapeError(url, `Il campo results letto da ${url} non e' un elenco.`);
  const datasets = results.filter(isCkanDataset);
  if (datasets.length !== results.length) throw new SnapshotShapeError(url, `Un record letto da ${url} non ha un identificatore testuale.`);
  return datasets;
}

// package_show restituisce un solo record dentro result.
function parseShownDataset(value: unknown, url: string): CkanDataset {
  if (!isCkanDataset(value)) throw new SnapshotShapeError(url, `Il dataset letto da ${url} non ha un identificatore testuale.`);
  return value;
}

// Un dataset che BDAP non pubblica: privato, o non attivo. package_show lo restituisce lo stesso
// a chiunque, ed è così che si riconosce; package_search non lo restituisce a chi non è
// autenticato.
function isWithheld(record: CkanDataset): boolean {
  const state = record["state"];
  return record["private"] === true || (typeof state === "string" && state !== "active");
}

// Una risposta dell'API CKAN: la busta { help, success, result }. Il download ha già ritentato
// `success: false`, un corpo che non è JSON e le pagine d'errore con stato 200 (bdap-fetch.ts);
// qui resta una risposta valida ma senza `success: true`, che è un cambio dell'API e non si
// ritenta.
async function fetchCkan<T>(url: string, parse: CkanParser<T>, options: BdapFetchOptions = {}): Promise<T> {
  const payload = await fetchBdapJson(url, options);
  if (!isRecord(payload) || payload["success"] !== true) throw new SnapshotShapeError(url, `La risposta CKAN letta da ${url} non ha success: true.`);
  return parse(payload["result"], url);
}

// ---------------------------------------------------------------------------
// Statistiche e famiglie di prodotto
// ---------------------------------------------------------------------------

function buildStats(datasets: readonly CatalogDatasetDraft[]): Omit<CatalogStats, "totalFamilies"> {
  const countBy = (field: "theme" | "contentType"): CatalogCount[] =>
    Object.entries(
      datasets.reduce<Record<string, number>>((counts, item) => {
        counts[item[field]] = (counts[item[field]] ?? 0) + 1;
        return counts;
      }, {})
    )
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "it"));

  const formats: Record<string, number> = {};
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

function familyCode(dataset: CatalogDatasetDraft): string {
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

function familyTitle(title: string): string {
  const escapedRegions = REGIONS.map(region => region.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return title
    .replace(/^\d{4}(?:\/\d{2}|\/(?:I|II|III|IV)\s*Trim\.?)?\s*-\s*/i, "")
    .replace(new RegExp(`^(?:${escapedRegions})\\s*-\\s*`, "i"), "")
    .replace(new RegExp(`\\s*-\\s*(?:${escapedRegions})$`, "i"), "")
    .replace(/\s+/g, " ")
    .trim();
}

function publicationYear(title: string): number | null {
  return Number(/^(?:19|20)\d{2}/.exec(title)?.[0]) || null;
}

function buildFamilies(datasets: readonly CatalogDatasetDraft[]): readonly CatalogFamily[] {
  const grouped = new Map<string, CatalogDatasetDraft[]>();
  for (const dataset of datasets) {
    const id = familyCode(dataset);
    dataset.familyId = id;
    const existing = grouped.get(id);
    if (existing) existing.push(dataset);
    else grouped.set(id, [dataset]);
  }
  return [...grouped]
    .map(([id, members]) => {
      const representative = members[0];
      // Un gruppo nasce solo insieme al suo primo membro: la mappa non ha voci vuote.
      if (representative === undefined) throw new ScriptError(`Famiglia senza pubblicazioni: ${id}`);
      const years = members
        .map(member => publicationYear(member.title))
        .filter((year): year is number => year !== null)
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

// Ricalcola le parti derivate dentro l'oggetto ricevuto: enrich-catalog.ts riscrive lo
// stesso catalogo che ha letto dal disco, quindi qui si modifica, non si ricostruisce.
export function enrichCatalog(catalog: EnrichableCatalog): EnrichedCatalog {
  for (const dataset of catalog.datasets) {
    dataset.contentType = inferContentType(dataset);
    dataset.resources = dataset.resources.map(normalizeStoredResource);
    dataset.formats = [...new Set(dataset.resources.filter(resource => resource.kind === "Dati").map(resource => resource.format))].sort();
  }
  const families = buildFamilies(catalog.datasets);
  const enriched = Object.assign(catalog, { families, stats: { ...buildStats(catalog.datasets), totalFamilies: families.length } });
  if (enriched.quality) enriched.quality.searchableDatasetCount = enriched.datasets.length;
  return enriched;
}

// Il catalogo arricchito diventa lo snapshot pubblicabile: qui si controlla quello che il
// tipo di lavorazione lascia aperto (la fonte, la nota di qualità e la famiglia che
// buildFamilies assegna a ogni pubblicazione), così il file scritto ha davvero la forma
// dichiarata una volta sola in src/site/types.ts.
function finishCatalog(catalog: EnrichedCatalog, destination: string): CatalogSnapshot {
  const { source, quality } = catalog;
  if (source === undefined) throw new SnapshotShapeError(destination, "Il catalogo non dichiara la fonte");
  if (quality === undefined) throw new SnapshotShapeError(destination, "Il catalogo non dichiara la nota di qualità");
  const datasets = catalog.datasets.map((dataset): CatalogDataset => {
    const { familyId } = dataset;
    if (familyId === undefined) throw new SnapshotShapeError(destination, `La pubblicazione ${dataset.id} non ha una famiglia`);
    return { ...dataset, familyId };
  });
  return { source, quality, stats: catalog.stats, datasets, families: catalog.families };
}

// catalog-families.json: il catalogo senza le pubblicazioni, quello che /catalogo legge per il
// primo disegno (140 KB invece di 6,4 MB). Stessi oggetti di catalog.json: un test controlla che il
// file pubblicato sia proprio questo ritaglio.
export function buildCatalogIndex(catalog: CatalogSnapshot): CatalogIndexSnapshot {
  return { source: catalog.source, quality: catalog.quality, stats: catalog.stats, families: catalog.families };
}

// catalog.json e il suo ritaglio si scrivono insieme, ognuno su un file temporaneo poi rinominato:
// li usano syncCatalog e enrich-catalog.ts, così nessuno dei due aggiorna uno senza l'altro.
export async function writeCatalogFiles(catalog: CatalogSnapshot, destination: string): Promise<void> {
  await mkdir(dirname(destination), { recursive: true });
  const index = resolve(dirname(destination), "catalog-families.json");
  for (const [path, body] of [
    [destination, catalog],
    [index, buildCatalogIndex(catalog)]
  ] as const) {
    const temporary = `${path}.tmp`;
    await writeFile(temporary, JSON.stringify(body));
    await rename(temporary, path);
  }
}

export async function syncCatalog({
  pageSize = DEFAULT_PAGE_SIZE,
  concurrency = DEFAULT_CONCURRENCY,
  output,
  fetchOptions = {}
}: SyncCatalogOptions = {}): Promise<CatalogSnapshot> {
  const destination = output ?? resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/catalog.json");
  console.log("Lettura dell'indice ufficiale BDAP…");
  const ids = await fetchCkan(`${API_ROOT}/package_list`, parseIdentifiers, { timeoutMs: 60_000, ...fetchOptions });
  const starts = Array.from({ length: Math.ceil(ids.length / pageSize) }, (_, index) => index * pageSize);
  let completed = 0;
  const pages = await mapLimit(starts, concurrency, async (start, _index, signal) => {
    const url = `${API_ROOT}/package_search?rows=${pageSize}&start=${start}`;
    const page = await fetchCkan(url, parseSearchResults, { ...PAGE_FETCH, ...fetchOptions, signal });
    completed += 1;
    console.log(`Metadati: ${completed}/${starts.length} pagine`);
    return page;
  });
  const unique = new Map(pages.flat().map((dataset): [string, CkanDataset] => [dataset.id, dataset]));
  if (!unique.size || [...unique.keys()].some(id => !ids.includes(id))) {
    throw new ScriptError("Il risultato della ricerca non è coerente con l'indice CKAN.");
  }

  // Un identificatore di package_list che la ricerca non restituisce non si dà per perso né per
  // pubblico: lo si chiede a package_show e lo si classifica. Pubblico: la ricerca l'aveva saltato
  // e il dataset entra nel catalogo. Privato o non attivo (BDAP li ritira dalla ricerca anonima ma
  // package_show li restituisce ancora): non è una pubblicazione aperta e resta fuori, contato in
  // quality. Se uno non si riesce a leggere, o la fonte risponde con un altro dataset, lo script si
  // ferma: nessun dataset manca dal catalogo senza che si sappia perché.
  const missing = ids.filter(id => !unique.has(id));
  const shown = await mapLimit(missing, concurrency, async (id, _index, signal) => {
    const url = `${API_ROOT}/package_show?id=${encodeURIComponent(id)}`;
    const record = await fetchCkan(url, parseShownDataset, { ...PAGE_FETCH, ...fetchOptions, signal });
    if (record.id !== id) throw new SnapshotShapeError(url, `package_show ha restituito il dataset ${record.id} al posto di ${id}.`);
    return record;
  });
  const withheld = shown.filter(isWithheld);
  for (const record of shown) if (!isWithheld(record)) unique.set(record.id, record);
  const withheldIds = new Set(withheld.map(record => record.id));
  const unaccounted = ids.filter(id => !unique.has(id) && !withheldIds.has(id));
  if (unaccounted.length > 0) {
    throw new ScriptError(
      `${unaccounted.length} identificatori dell'indice CKAN non sono né nel catalogo né tra i dataset non pubblici, per esempio ${unaccounted.slice(0, 3).join(", ")}.`
    );
  }
  console.log(
    `Fuori dalla ricerca: ${missing.length} identificatori, ${missing.length - withheld.length} pubblici recuperati con package_show, ${withheld.length} privati o non attivi lasciati fuori.`
  );

  const datasets = [...unique.values()]
    .map(normalizeDataset)
    // Date.parse converte in stringa prima di leggere: "0" è quello che l'originale
    // passava scrivendo 0, e vale come una data lontanissima invece che NaN.
    .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated) || a.title.localeCompare(b.title, "it"));
  const enriched = enrichCatalog({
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
      unindexedIdentifiers: withheld.length,
      note: "package_list include anche dataset che BDAP ha reso privati: package_search non li restituisce, package_show sì. Ogni identificatore che la ricerca non restituisce viene letto con package_show: se è pubblico entra nel catalogo, se è privato resta fuori. Il portale cataloga solo le pubblicazioni aperte e dichiara quante ne ha lasciate fuori."
    },
    datasets
  });
  const catalog = finishCatalog(enriched, destination);

  await writeCatalogFiles(catalog, destination);
  console.log(`Catalogo scritto in ${destination}: ${datasets.length} dataset.`);
  return catalog;
}

const entryPoint = process.argv[1];
const isDirectRun = entryPoint !== undefined && import.meta.url === pathToFileURL(resolve(entryPoint)).href;
if (isDirectRun) {
  syncCatalog().catch(exitOnFailure);
}
