// «Il viaggio di un euro»: quanto costa, dal lavoro al carrello, ogni euro che si spende.
// Scarica da Eurostat i redditi dei quattro casi standard del modello fiscale (earn_nt_net),
// il cuneo fiscale pubblicato (earn_nt_taxwedge, solo per verifica), il gettito di IVA e accise
// (gov_10a_taxag), la spesa per consumi delle famiglie (nama_10_gdp), la spesa pubblica per funzione
// (gov_10a_exp), lo stesso single medio nei 27 paesi dell'UE (earn_nt_net) e il rendimento del BTP
// decennale (irt_lt_mcby_a); dal Bollettino petrolifero settimanale della Commissione europea
// (DG Energia) i prezzi della benzina con e senza tasse. Le aliquote di legge (IVA, redditi
// finanziari, bollo) sono curate a mano qui sotto, ognuna con la norma e l'indirizzo del testo
// ufficiale, come l'indice ISTAT di sync-inflation.ts. Nessuna di queste fonti è BDAP: sono
// fonti esterne dichiarate.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  EuroJourneyCase,
  EuroJourneyCaseId,
  EuroJourneyConsumption,
  EuroJourneyCountries,
  EuroJourneyCountry,
  EuroJourneyEarnings,
  EuroJourneyFuel,
  EuroJourneyFuelPrice,
  EuroJourneyFuelWeek,
  EuroJourneyFuelYear,
  EuroJourneyLaw,
  EuroJourneyLawId,
  EuroJourneyRate,
  EuroJourneyRates,
  EuroJourneySnapshot,
  EuroJourneySpending,
  EuroJourneyYield
} from "../src/site/types.ts";
import { averageRateInYear, litreBreakdown, rateOn } from "../src/site/euro-journey-model.ts";
import { COUNTRIES } from "../src/site/europe-model.ts";
import { OfficialHostError, ScriptError, SnapshotShapeError } from "./errors.ts";
import { isoUpdated, officialEurostatUrl } from "./sync-come-va.ts";
import { parseWorkbook, type SheetRows, type Workbook } from "./sync-wealth.ts";

const OUTPUT = fileURLToPath(new URL("../public/data/euro-journey.json", import.meta.url));
const API = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/";

// Il primo anno raccontato: il 2002, quando l'euro è arrivato nei portafogli.
export const START_YEAR = 2002;

// Il primo anno stimato dal Centro comune di ricerca della Commissione (EUROMOD) invece che
// dall'OCSE: i metadati di Eurostat (earn_net_esms) dicono che per questo il 2024 è segnato "b".
// La pagina racconta quel passaggio; se Eurostat smettesse di segnarlo, la validazione si ferma.
export const JRC_FIRST_YEAR = 2024;

// I quattro casi del modello fiscale, nell'ordine in cui la pagina li propone.
export const CASES = [
  { id: "low", code: "P1_NCH_AW67" },
  { id: "average", code: "P1_NCH_AW100" },
  { id: "high", code: "P1_NCH_AW167" },
  { id: "family", code: "CPL_CH2_AW100" }
] as const satisfies readonly { readonly id: EuroJourneyCaseId; readonly code: string }[];

// Le voci della spesa pubblica che la pagina legge, con il codice COFOG di Eurostat.
const SPENDING_CODES = {
  total: "TOTAL",
  oldAge: "GF1002",
  survivors: "GF1003",
  socialProtection: "GF10",
  health: "GF07",
  economy: "GF04",
  education: "GF09",
  debt: "GF0107"
} as const satisfies Readonly<Record<Exclude<keyof EuroJourneySpending, "year">, string>>;

const EU27 = "EU27_2020";

// Le serie Eurostat: la chiave SDMX fissa tutte le dimensioni tranne il tempo.
export const SOURCE_DATASETS = [
  { id: "earnings", code: "earn_nt_net", key: `A.EUR.TOTAL+GRS+SOC+TAX+FAM+NET.${CASES.map(item => item.code).join("+")}.IT` },
  // Il cuneo fiscale pubblicato (single al 67% del salario medio): serve a verificare che il
  // costo del lavoro letto in earn_nt_net sia davvero quello su cui Eurostat calcola il cuneo.
  { id: "taxWedge", code: "earn_nt_taxwedge", key: "A.RT.IT" },
  { id: "taxes", code: "gov_10a_taxag", key: "A.MIO_EUR.S13.D211+D214A.IT" },
  { id: "consumption", code: "nama_10_gdp", key: "A.CP_MEUR.P31_S14.IT" },
  { id: "spending", code: "gov_10a_exp", key: `A.MIO_EUR.S13.${Object.values(SPENDING_CODES).join("+")}.TE.IT` },
  { id: "countries", code: "earn_nt_net", key: `A.EUR.TOTAL+NET.P1_NCH_AW100.${[...COUNTRIES, EU27].join("+")}` },
  { id: "bondYield", code: "irt_lt_mcby_a", key: "A.MCBY.IT" }
] as const;

export type SourceDataset = (typeof SOURCE_DATASETS)[number];
export type DatasetId = SourceDataset["id"];

// La pagina del Bollettino: il nome del file storico non cambia, ma il suo indirizzo di
// download sì, quindi lo si ricava dalla pagina ufficiale invece di fissarlo qui.
export const OIL_BULLETIN_PAGE = "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en";
const OIL_BULLETIN_HOST = "energy.ec.europa.eu";

// ---------------------------------------------------------------------------
// Le norme: aliquote e regole curate a mano, ciascuna con il testo ufficiale
// ---------------------------------------------------------------------------

// Il testo di legge si apre su Normattiva nella versione in vigore a questa data. La vista di
// oggi non basta: dal 1° gennaio 2027 l'art. 16 e la tabella A del DPR 633/1972 sono abrogati dal
// D.Lgs. 19 gennaio 2026, n. 10, e l'art. 2 del D.Lgs. 239/1996 dal D.Lgs. 24 marzo 2025, n. 33,
// e chi apriva il link avrebbe letto «articolo abrogato». Quando la serie arriverà al 2027, le
// aliquote di quell'anno andranno cercate nei nuovi testi unici.
const LAW_TEXT_DATE = "2025-12-31";

const normattiva = (urn: string): string => `https://www.normattiva.it/uri-res/N2Ls?${urn}!vig=${LAW_TEXT_DATE}`;

const DPR_633_ART_16 = normattiva("urn:nir:stato:decreto.del.presidente.della.repubblica:1972-10-26;633~art16");
const DL_138_2011_ART_2 = normattiva("urn:nir:stato:decreto.legge:2011-08-13;138~art2");
const DL_201_2011_ART_19 = normattiva("urn:nir:stato:decreto.legge:2011-12-06;201~art19");

// Le aliquote di legge, curate a mano: la data da cui valgono, la norma con articolo e comma e il
// testo ufficiale. since: null vuol dire «già in vigore nel 2002». Ogni indirizzo è stato aperto
// e letto: il testo alla data LAW_TEXT_DATE contiene la misura scritta qui (per la L. 147/2013 il
// comma 581 sta nella sesta pagina dell'articolo, che Normattiva divide in pagine da cento
// commi). Le aliquote dei redditi finanziari e il bollo partono dal 2012 perché prima cambiavano
// da prodotto a prodotto e il bollo non era proporzionale: la pagina lo dice invece di inventare
// un valore unico.
export const RATES: Readonly<EuroJourneyRates> = {
  vatStandard: [
    {
      since: null,
      rate: 20,
      reference: "D.L. 29 settembre 1997, n. 328, art. 1, commi 1 e 7 (dal 1° ottobre 1997)",
      url: normattiva("urn:nir:stato:decreto.legge:1997-09-29;328~art1")
    },
    {
      since: "2011-09-17",
      rate: 21,
      reference:
        "D.L. 13 agosto 2011, n. 138, art. 2, commi 2-bis e 2-ter, aggiunti dalla legge di conversione 14 settembre 2011, n. 148, in vigore dal 17 settembre 2011",
      url: DL_138_2011_ART_2
    },
    {
      since: "2013-10-01",
      rate: 22,
      reference:
        "D.L. 6 luglio 2011, n. 98, art. 40, comma 1-ter, come modificato dalla L. 24 dicembre 2012, n. 228, art. 1, comma 480, e dal D.L. 28 giugno 2013, n. 76, art. 11, comma 1, lettera a)",
      url: normattiva("urn:nir:stato:decreto.legge:2011-07-06;98~art40")
    }
  ],
  vatReduced: [
    {
      since: null,
      rate: 10,
      reference:
        "DPR 26 ottobre 1972, n. 633, art. 16, secondo comma, e tabella A, parte III, n. 121 (somministrazioni di alimenti e bevande); già al 10% nel 1997: D.L. 29 settembre 1997, n. 328, art. 1, comma 6",
      url: DPR_633_ART_16
    }
  ],
  vatSuperReduced: [
    {
      since: null,
      rate: 4,
      reference:
        "DPR 26 ottobre 1972, n. 633, art. 16, secondo comma, e tabella A, parte II, n. 3 (latte fresco) e n. 15 (pane); già al 4% nel 1997: D.L. 29 settembre 1997, n. 328, art. 1, comma 6",
      url: DPR_633_ART_16
    }
  ],
  governmentBonds: [
    {
      since: null,
      rate: 12.5,
      reference:
        "D.Lgs. 1° aprile 1996, n. 239, art. 2, comma 1; esclusi dagli aumenti al 20% e al 26%: D.L. 138/2011, art. 2, comma 7, lettera a), e D.L. 66/2014, art. 3, comma 2, lettera a)",
      url: normattiva("urn:nir:stato:decreto.legislativo:1996-04-01;239~art2")
    }
  ],
  otherInvestments: [
    { since: "2012-01-01", rate: 20, reference: "D.L. 13 agosto 2011, n. 138, art. 2, commi 6 e 9", url: DL_138_2011_ART_2 },
    {
      since: "2014-07-01",
      rate: 26,
      reference: "D.L. 24 aprile 2014, n. 66, art. 3, commi 1 e 6",
      url: normattiva("urn:nir:stato:decreto.legge:2014-04-24;66~art3")
    }
  ],
  stampDuty: [
    {
      since: "2012-01-01",
      rate: 0.1,
      reference: "D.L. 6 dicembre 2011, n. 201, art. 19, comma 1, che riscrive la tariffa del DPR 26 ottobre 1972, n. 642, art. 13, comma 2-ter",
      url: DL_201_2011_ART_19
    },
    { since: "2013-01-01", rate: 0.15, reference: "D.L. 6 dicembre 2011, n. 201, art. 19, comma 1", url: DL_201_2011_ART_19 },
    {
      since: "2014-01-01",
      rate: 0.2,
      reference: "L. 27 dicembre 2013, n. 147, art. 1, comma 581, lettera a)",
      url: normattiva("urn:nir:stato:legge:2013-12-27;147~art1-com581")
    }
  ]
};

// Le due regole che la scomposizione del litro usa, nell'ordine in cui la pagina le cita. La
// benzina per i veicoli non compare nella tabella A (vi compaiono solo i prodotti petroliferi per
// produrre energia elettrica e per l'agricoltura e la pesca, parte III, n. 104 e n. 106), quindi
// paga l'aliquota ordinaria; e nella base su cui si calcola l'IVA entrano le altre imposte, accisa
// compresa, come dice la direttiva europea sull'IVA che il DPR 633/1972 recepisce.
export const LAWS: readonly EuroJourneyLaw[] = [
  { id: "petrolVat", reference: "DPR 26 ottobre 1972, n. 633, art. 16, primo comma, e tabella A", url: DPR_633_ART_16 },
  {
    id: "vatOnExcise",
    reference: "Direttiva 2006/112/CE, art. 78, primo comma, lettera a)",
    url: "https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:32006L0112"
  }
];

// I siti dei testi di legge: Normattiva per le norme italiane, EUR-Lex per quelle europee. Un
// indirizzo di norma su un altro host ferma la validazione: la norma accanto a un'aliquota deve
// portare al testo ufficiale, non a un riassunto.
const LEGAL_HOSTS: ReadonlySet<string> = new Set(["www.normattiva.it", "eur-lex.europa.eu"]);

export function officialLegalUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || !LEGAL_HOSTS.has(url.hostname) || url.port || url.username || url.password)
    throw new OfficialHostError(url.href, `Testo di legge fuori dai siti ufficiali: ${url.origin}${url.pathname}`);
  return url;
}

// Le chiavi delle aliquote, per scorrerle con il loro tipo invece che con Object.entries.
const RATE_KEYS = [
  "vatStandard",
  "vatReduced",
  "vatSuperReduced",
  "governmentBonds",
  "otherInvestments",
  "stampDuty"
] as const satisfies readonly (keyof EuroJourneyRates)[];

// ---------------------------------------------------------------------------
// Indirizzi: solo HTTPS sugli host ufficiali, nessuna credenziale né porta
// ---------------------------------------------------------------------------

// Il controllo sull'host Eurostat è quello di sync-come-va.ts, che a sua volta usa quello unico di
// sync-europe.ts con il percorso SDMX 2.1: una sola allowlist per tutto il portale.
export function queryUrl(spec: SourceDataset): string {
  const url = officialEurostatUrl(`${API}${spec.code}/${spec.key}`);
  url.searchParams.set("format", "SDMX-CSV");
  url.searchParams.set("compressed", "false");
  url.searchParams.set("startPeriod", String(START_YEAR));
  return url.href;
}

// Il sito della DG Energia della Commissione: un host solo, scritto per intero. Un controllo
// sul suffisso (…ec.europa.eu) lascerebbe passare qualunque sottodominio della Commissione.
export function officialEnergyUrl(value: string | URL): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== OIL_BULLETIN_HOST || url.port || url.username || url.password)
    throw new OfficialHostError(url.href, `URL della Commissione europea non ufficiale: ${url.origin}${url.pathname}`);
  return url;
}

// Il fetch da usare: i test ne passano uno finto, la sincronizzazione vera usa quello di Node.
export type FetchLike = (input: URL, init: RequestInit) => Promise<Response>;

// Segue al massimo tre redirect, ricontrollando l'host a ogni passo: un redirect verso un altro
// dominio si ferma qui invece di essere seguito in silenzio.
async function fetchChecked(value: string | URL, check: (url: string | URL) => URL, fetchImpl: FetchLike): Promise<Response> {
  let url = check(value);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const response = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new ScriptError(`Redirect senza destinazione da ${url.href}`);
      url = check(new URL(location, url));
      continue;
    }
    if (!response.ok) throw new ScriptError(`HTTP ${response.status} da ${url.href}`);
    return response;
  }
  throw new ScriptError(`Troppi redirect da ${String(value)}`);
}

const eurostatCheck = (value: string | URL): URL => officialEurostatUrl(String(value));

// ---------------------------------------------------------------------------
// SDMX-CSV: una riga per osservazione, le dimensioni per nome di colonna
// ---------------------------------------------------------------------------

// Una osservazione con tutte le colonne della riga: qui servono anche le dimensioni (il caso, la
// voce del reddito, la voce di bilancio), non solo paese e periodo.
export type SdmxRecord = ReadonlyMap<string, string>;

export function readSdmxTable(text: string): readonly SdmxRecord[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  const [headerLine, ...body] = lines;
  if (headerLine === undefined || body.length === 0) throw new ScriptError("CSV Eurostat vuoto");
  const header = headerLine.split(",").map(cell => cell.trim());
  for (const column of ["TIME_PERIOD", "OBS_VALUE", "LAST UPDATE"]) {
    if (!header.includes(column)) throw new ScriptError(`Colonna ${column} mancante nel CSV Eurostat`);
  }
  // Le etichette delle serie qui interrogate non contengono virgole: una riga di lunghezza
  // diversa dall'intestazione vuol dire che il formato è cambiato, e ci si ferma.
  return body.map(line => {
    const cells = line.split(",");
    if (cells.length !== header.length) throw new ScriptError(`Riga CSV Eurostat con ${cells.length} campi invece di ${header.length}: ${line}`);
    return new Map(header.map((name, index): [string, string] => [name, cells[index] ?? ""]));
  });
}

function cell(record: SdmxRecord, column: string): string {
  const value = record.get(column);
  if (value === undefined) throw new ScriptError(`Colonna ${column} mancante nella riga Eurostat`);
  return value;
}

// Il valore numerico di una riga, oppure null se Eurostat non lo pubblica (cella vuota).
function numberOf(record: SdmxRecord): number | null {
  const text = cell(record, "OBS_VALUE");
  if (text === "") return null;
  const value = Number(text);
  if (!Number.isFinite(value)) throw new ScriptError(`Valore non numerico nel CSV Eurostat: ${text}`);
  return value;
}

function yearOf(record: SdmxRecord): number {
  const period = cell(record, "TIME_PERIOD");
  if (!/^\d{4}$/.test(period)) throw new ScriptError(`Periodo non annuale nel CSV Eurostat: ${period}`);
  return Number(period);
}

// La data di aggiornamento dichiarata: la stessa in ogni riga di un dataset.
function updatedOf(records: readonly SdmxRecord[]): string {
  const [first] = records;
  if (first === undefined) throw new ScriptError("CSV Eurostat senza righe");
  return isoUpdated(cell(first, "LAST UPDATE"));
}

// ---------------------------------------------------------------------------
// Dalle tabelle Eurostat alle serie dello snapshot
// ---------------------------------------------------------------------------

type EarningsItem = "TOTAL" | "GRS" | "SOC" | "TAX" | "FAM" | "NET";
const EARNINGS_ITEMS: readonly EarningsItem[] = ["TOTAL", "GRS", "SOC", "TAX", "FAM", "NET"];

// Gli anni di un caso: le sei voci dell'anno devono esserci tutte, o l'anno resta fuori.
export function buildCase(records: readonly SdmxRecord[], spec: (typeof CASES)[number]): EuroJourneyCase {
  const byYear = new Map<number, Map<EarningsItem, number>>();
  const flags = new Map<number, string>();
  for (const record of records) {
    if (cell(record, "ecase") !== spec.code || cell(record, "currency") !== "EUR" || cell(record, "geo") !== "IT") continue;
    const item = EARNINGS_ITEMS.find(code => code === cell(record, "estruct"));
    const value = numberOf(record);
    if (item === undefined || value === null) continue;
    const year = yearOf(record);
    if (year < START_YEAR) continue;
    const row = byYear.get(year) ?? new Map<EarningsItem, number>();
    row.set(item, value);
    byYear.set(year, row);
    // Il segnale di interruzione vale per l'anno: basta che una voce lo porti.
    const flag = record.get("OBS_FLAG") ?? "";
    if (flag.includes("b")) flags.set(year, "b");
  }
  const years = [...byYear]
    .flatMap(([year, row]): EuroJourneyEarnings[] => {
      const [labourCost, gross, employeeContributions, incomeTax, familyAllowances, net] = EARNINGS_ITEMS.map(item => row.get(item));
      if (
        labourCost === undefined ||
        gross === undefined ||
        employeeContributions === undefined ||
        incomeTax === undefined ||
        familyAllowances === undefined ||
        net === undefined
      )
        return [];
      return [{ year, labourCost, gross, employeeContributions, incomeTax, familyAllowances, net, flag: flags.get(year) ?? "" }];
    })
    .sort((left, right) => left.year - right.year);
  return { id: spec.id, code: spec.code, years };
}

export function buildConsumption(taxes: readonly SdmxRecord[], spending: readonly SdmxRecord[]): EuroJourneyConsumption[] {
  const pick = (records: readonly SdmxRecord[], item: string): Map<number, number> => {
    const values = new Map<number, number>();
    for (const record of records) {
      const value = numberOf(record);
      if (cell(record, "na_item") !== item || cell(record, "geo") !== "IT" || value === null) continue;
      values.set(yearOf(record), value);
    }
    return values;
  };
  const vat = pick(taxes, "D211");
  const excise = pick(taxes, "D214A");
  const household = pick(spending, "P31_S14");
  return [...household]
    .flatMap(([year, householdSpending]): EuroJourneyConsumption[] => {
      const vatValue = vat.get(year);
      const exciseValue = excise.get(year);
      if (year < START_YEAR || vatValue === undefined || exciseValue === undefined) return [];
      return [{ year, vat: vatValue, excise: exciseValue, householdSpending }];
    })
    .sort((left, right) => left.year - right.year);
}

// La spesa pubblica per funzione, nell'ultimo anno che ha tutte le voci: una voce mancante non diventa zero.
export function buildSpending(records: readonly SdmxRecord[]): EuroJourneySpending {
  const byYear = new Map<number, Map<string, number>>();
  for (const record of records) {
    const value = numberOf(record);
    if (cell(record, "geo") !== "IT" || cell(record, "sector") !== "S13" || cell(record, "na_item") !== "TE" || value === null) continue;
    const year = yearOf(record);
    byYear.set(year, (byYear.get(year) ?? new Map<string, number>()).set(cell(record, "cofog99"), value));
  }
  const complete = [...byYear].filter(([, row]) => Object.values(SPENDING_CODES).every(code => row.has(code))).sort(([left], [right]) => right - left)[0];
  if (complete === undefined) throw new ScriptError("Nessun anno completo della spesa pubblica per funzione");
  const [year, row] = complete;
  const pick = (code: string): number => {
    const value = row.get(code);
    if (value === undefined) throw new ScriptError(`Voce ${code} mancante nel ${year}`);
    return value;
  };
  return {
    year,
    total: pick(SPENDING_CODES.total),
    oldAge: pick(SPENDING_CODES.oldAge),
    survivors: pick(SPENDING_CODES.survivors),
    socialProtection: pick(SPENDING_CODES.socialProtection),
    health: pick(SPENDING_CODES.health),
    economy: pick(SPENDING_CODES.economy),
    education: pick(SPENDING_CODES.education),
    debt: pick(SPENDING_CODES.debt)
  };
}

// Il single medio nei 27 paesi e nell'UE, nell'anno della pagina: se ne manca uno la sincronizzazione si
// ferma, perché la classifica dice «su 27».
export function buildCountries(records: readonly SdmxRecord[], year: number): EuroJourneyCountries {
  const country = (geo: string): EuroJourneyCountry => {
    const pick = (item: "TOTAL" | "NET"): number => {
      const record = records.find(row => cell(row, "geo") === geo && cell(row, "estruct") === item && yearOf(row) === year);
      const value = record === undefined ? null : numberOf(record);
      if (value === null) throw new ScriptError(`Stipendio medio ${item} mancante per ${geo} nel ${year}`);
      return value;
    };
    return { geo, labourCost: pick("TOTAL"), net: pick("NET") };
  };
  return { year, eu: country(EU27), rows: COUNTRIES.map(country) };
}

export function buildYields(records: readonly SdmxRecord[]): EuroJourneyYield[] {
  return records
    .flatMap((record): EuroJourneyYield[] => {
      const value = numberOf(record);
      if (cell(record, "geo") !== "IT" || value === null) return [];
      const year = yearOf(record);
      return year >= START_YEAR ? [{ year, value }] : [];
    })
    .sort((left, right) => left.year - right.year);
}

// Il cuneo fiscale pubblicato, anno per anno: solo per la verifica in validateSnapshot.
export function buildTaxWedge(records: readonly SdmxRecord[]): ReadonlyMap<number, number> {
  const wedge = new Map<number, number>();
  for (const record of records) {
    const value = numberOf(record);
    if (cell(record, "geo") === "IT" && value !== null) wedge.set(yearOf(record), value);
  }
  return wedge;
}

// ---------------------------------------------------------------------------
// Il Bollettino petrolifero: dal foglio settimanale alle medie annue
// ---------------------------------------------------------------------------

// L'indirizzo del file storico dentro la pagina ufficiale (il link porta il nome del file nel
// parametro filename). Relativo alla pagina, come lo scrive il sito della Commissione.
export function findHistoryFileUrl(html: string): URL {
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map(match => (match[1] ?? "").replaceAll("&amp;", "&"));
  const found = hrefs.find(href => /Prices_History[^"]*\.xlsx/i.test(href));
  if (found === undefined) throw new ScriptError("Nessun file storico dei prezzi nella pagina del Bollettino petrolifero");
  return officialEnergyUrl(new URL(found, OIL_BULLETIN_PAGE));
}

// Le date del foglio sono numeri seriali di Excel: giorni dal 30 dicembre 1899.
export function excelDate(serial: string): string | null {
  if (!/^\d{5}$/.test(serial)) return null;
  return new Date(Date.UTC(1899, 11, 30) + Number(serial) * 86_400_000).toISOString().slice(0, 10);
}

// La colonna di una serie, cercata per nome nella prima riga del foglio.
function columnOf(rows: SheetRows, name: string): number {
  const index = (rows[0] ?? []).indexOf(name);
  if (index < 0) throw new ScriptError(`Colonna ${name} mancante nel Bollettino petrolifero`);
  return index;
}

// Data -> prezzo della benzina in euro per 1000 litri, come lo pubblica il foglio. Il gasolio
// resta nel file: la pagina parla di un litro di benzina, e una serie scaricata e mai mostrata
// sarebbe un dato in più da validare senza un lettore.
function weeklyPrices(rows: SheetRows, column: string): Map<string, number> {
  const index = columnOf(rows, column);
  const prices = new Map<string, number>();
  for (const row of rows) {
    const date = excelDate(row[0] ?? "");
    const value = Number(row[index] ?? "");
    if (date === null || !(value > 0)) continue;
    prices.set(date, value);
  }
  return prices;
}

// Una settimana per l'Italia: il litro di benzina con e senza tasse, in euro al litro, per ogni
// data che ha tutti e due i prezzi. Quali settimane sono prezzi veri lo decide plausibleWeeks.
export function readFuelWeeks(workbook: Workbook): EuroJourneyFuelWeek[] {
  const withTaxes = workbook.get("Prices with taxes");
  const withoutTaxes = workbook.get("Prices wo taxes");
  if (withTaxes === undefined || withoutTaxes === undefined) throw new ScriptError("Fogli dei prezzi mancanti nel Bollettino petrolifero");
  const gross = weeklyPrices(withTaxes, "IT_price_with_tax_euro95");
  const net = weeklyPrices(withoutTaxes, "IT_price_wo_tax_euro95");
  const litre = (value: number): number => Math.round(value * 10) / 10_000;
  return [...gross]
    .flatMap(([date, priceWith]): EuroJourneyFuelWeek[] => {
      const priceWithout = net.get(date);
      if (priceWithout === undefined) return [];
      return [{ date, petrol: { withTaxes: litre(priceWith), withoutTaxes: litre(priceWithout) } }];
    })
    .sort((left, right) => (left.date < right.date ? -1 : left.date > right.date ? 1 : 0));
}

// L'accisa che un prezzo implica, in euro al litro: prezzo con le tasse diviso (1 + IVA ordinaria
// di quel giorno) meno prezzo senza tasse. È la stessa scomposizione del litro che fa la pagina.
export function impliedExcise(price: EuroJourneyFuelPrice, date: string): number {
  const vat = rateOn(RATES.vatStandard, date);
  if (vat === null) throw new ScriptError(`Aliquota IVA ordinaria mancante il ${date}`);
  return litreBreakdown(price, vat).excise;
}

// La fascia in cui l'accisa implicita di una settimana è un prezzo vero. Sulle 1.086 settimane del
// file letto il 30 settembre 2026 va da 0,473 (primavera 2026) a 0,731 euro al litro (2014): fuori
// dalla fascia c'era solo il 1° aprile 2013, con 193 euro per mille litri in tutti e due i fogli.
export const EXCISE_RANGE = { min: 0.4, max: 0.9 } as const;

export function excisePlausible(excise: number): boolean {
  return excise >= EXCISE_RANGE.min && excise <= EXCISE_RANGE.max;
}

// Le settimane che sono prezzi veri e quelle che sono errori del foglio: il prezzo con le tasse
// deve superare quello senza, e l'accisa implicita deve stare nella fascia. Le scartate restano
// fuori dalle medie e anche dall'ultima settimana, e la sincronizzazione le elenca.
export interface FuelWeekSplit {
  readonly kept: readonly EuroJourneyFuelWeek[];
  readonly dropped: readonly EuroJourneyFuelWeek[];
}

export function plausibleWeeks(weeks: readonly EuroJourneyFuelWeek[]): FuelWeekSplit {
  const kept: EuroJourneyFuelWeek[] = [];
  const dropped: EuroJourneyFuelWeek[] = [];
  for (const week of weeks) {
    const valid = week.petrol.withTaxes > week.petrol.withoutTaxes && excisePlausible(impliedExcise(week.petrol, week.date));
    (valid ? kept : dropped).push(week);
  }
  return { kept, dropped };
}

// Le medie annue delle settimane pubblicate, per i soli anni conclusi: l'anno dell'ultima
// settimana è ancora aperto e la sua media non sarebbe confrontabile con le altre.
export function buildFuel(weeks: readonly EuroJourneyFuelWeek[]): EuroJourneyFuel {
  const latest = weeks.at(-1);
  if (latest === undefined) throw new ScriptError("Nessuna settimana per l'Italia nel Bollettino petrolifero");
  const openYear = Number(latest.date.slice(0, 4));
  const byYear = new Map<number, EuroJourneyFuelWeek[]>();
  for (const week of weeks) {
    const year = Number(week.date.slice(0, 4));
    if (year >= openYear) continue;
    byYear.set(year, [...(byYear.get(year) ?? []), week]);
  }
  const average = (list: readonly EuroJourneyFuelWeek[], pick: (price: EuroJourneyFuelPrice) => number): number =>
    Math.round((list.reduce((sum, week) => sum + pick(week.petrol), 0) / list.length) * 10_000) / 10_000;
  const years = [...byYear]
    .map(([year, list]): EuroJourneyFuelYear => ({
      year,
      weeks: list.length,
      petrol: { withTaxes: average(list, price => price.withTaxes), withoutTaxes: average(list, price => price.withoutTaxes) }
    }))
    .sort((left, right) => left.year - right.year);
  return { years, latest };
}

// ---------------------------------------------------------------------------
// Lo snapshot
// ---------------------------------------------------------------------------

export interface EuroJourneyInputs {
  readonly csvByDataset: Readonly<Record<DatasetId, string>>;
  readonly fuelWeeks: readonly EuroJourneyFuelWeek[];
  readonly oilBulletinFile: string;
  readonly retrievedAt?: string;
}

export function buildSnapshot({ csvByDataset, fuelWeeks, oilBulletinFile, retrievedAt = new Date().toISOString() }: EuroJourneyInputs): EuroJourneySnapshot {
  const tables = {
    earnings: readSdmxTable(csvByDataset.earnings),
    taxWedge: readSdmxTable(csvByDataset.taxWedge),
    taxes: readSdmxTable(csvByDataset.taxes),
    consumption: readSdmxTable(csvByDataset.consumption),
    spending: readSdmxTable(csvByDataset.spending),
    countries: readSdmxTable(csvByDataset.countries),
    bondYield: readSdmxTable(csvByDataset.bondYield)
  } as const satisfies Record<DatasetId, readonly SdmxRecord[]>;
  const allCases = CASES.map(spec => buildCase(tables.earnings, spec));
  const allConsumption = buildConsumption(tables.taxes, tables.consumption);
  // L'ultimo anno raccontato è quello che hanno tutti: i quattro casi e i consumi. Se Eurostat
  // pubblica un anno di redditi prima dei conti nazionali, quell'anno aspetta. Un elenco vuoto
  // ferma la sincronizzazione qui, con il suo nome, invece di diventare un anno inventato.
  const lastYearOf = (years: readonly { readonly year: number }[], what: string): number => {
    const last = years.at(-1);
    if (last === undefined) throw new ScriptError(`Nessun anno pubblicato per ${what}`);
    return last.year;
  };
  const lastYears = [...allCases.map(item => lastYearOf(item.years, item.code)), lastYearOf(allConsumption, "i consumi")];
  const latestYear = Math.min(...lastYears);
  const inWindow = (year: number): boolean => year >= START_YEAR && year <= latestYear;
  const cases = allCases.map(item => ({ ...item, years: item.years.filter(row => inWindow(row.year)) }));
  const consumption = allConsumption.filter(row => inWindow(row.year));
  // Tutti gli anni che Eurostat segna come interruzione di serie in almeno un caso, una volta sola
  // e in ordine: la pagina li segna tutti, non solo il primo.
  const breakYears = [...new Set(cases.flatMap(item => item.years.filter(row => row.flag.includes("b")).map(row => row.year)))].sort(
    (left, right) => left - right
  );
  const fuel = buildFuel(fuelWeeks);
  const snapshot: EuroJourneySnapshot = {
    source: {
      label: "Eurostat · Commissione europea",
      retrievedAt,
      datasets: SOURCE_DATASETS.map(spec => ({ id: spec.id, code: spec.code, apiUrl: queryUrl(spec), updated: updatedOf(tables[spec.id]) })),
      oilBulletin: { pageUrl: OIL_BULLETIN_PAGE, fileUrl: oilBulletinFile, latestWeek: fuel.latest.date },
      laws: LAWS
    },
    coverage: { startYear: START_YEAR, latestYear, breakYears },
    cases,
    consumption,
    spending: buildSpending(tables.spending),
    countries: buildCountries(tables.countries, latestYear),
    fuel,
    bondYields: buildYields(tables.bondYield),
    rates: RATES
  };
  validateSnapshot(snapshot, buildTaxWedge(tables.taxWedge));
  return snapshot;
}

// Gli anni di un elenco sono contigui dal primo all'ultimo, senza buchi né doppioni.
function contiguous(years: readonly number[], first: number, last: number): boolean {
  return years.length === last - first + 1 && years.every((year, index) => year === first + index);
}

// Le regole di legge, nell'ordine della pagina: gli id attesi, una norma scritta e un indirizzo.
const LAW_IDS = ["petrolVat", "vatOnExcise"] as const satisfies readonly EuroJourneyLawId[];

function ratesInOrder(list: readonly EuroJourneyRate[]): boolean {
  return (
    list.length > 0 &&
    list.every((entry, index) => {
      const previous = list[index - 1];
      if (!(entry.rate > 0 && entry.rate < 100) || entry.reference.trim() === "" || entry.url.trim() === "") return false;
      if (entry.since !== null && !/^\d{4}-\d{2}-\d{2}$/.test(entry.since)) return false;
      // Solo la prima voce può non avere data; le altre vengono dopo la precedente.
      if (previous === undefined) return true;
      return entry.since !== null && (previous.since === null || previous.since < entry.since);
    })
  );
}

export function validateSnapshot(snapshot: EuroJourneySnapshot, publishedWedge: ReadonlyMap<number, number>): void {
  const fail = (message: string): never => {
    throw new SnapshotShapeError(OUTPUT, message);
  };
  const { coverage } = snapshot;
  if (!Number.isFinite(Date.parse(snapshot.source.retrievedAt))) fail("retrievedAt non valido");
  if (coverage.startYear !== START_YEAR || coverage.latestYear < 2024) fail(`Copertura inattesa: ${coverage.startYear}–${coverage.latestYear}`);
  // Le interruzioni di serie: in ordine, una volta sola, dentro la finestra; fra queste il
  // passaggio al Centro comune di ricerca; e ogni anno segnato "b" in un caso è nell'elenco.
  const { breakYears } = coverage;
  const ordered = breakYears.every(
    (year, index) => year >= coverage.startYear && year <= coverage.latestYear && (index === 0 || year > (breakYears[index - 1] ?? Number.POSITIVE_INFINITY))
  );
  if (!ordered) fail(`Interruzioni di serie non valide: ${breakYears.join(", ")}`);
  if (!breakYears.includes(JRC_FIRST_YEAR)) fail(`Manca l'interruzione di serie del ${JRC_FIRST_YEAR}, il passaggio dall'OCSE al Centro comune di ricerca`);
  for (const item of snapshot.cases) {
    for (const row of item.years) {
      if (row.flag.includes("b") && !breakYears.includes(row.year)) fail(`Interruzione di serie del ${row.year} (${item.code}) non segnata`);
    }
  }
  for (const spec of SOURCE_DATASETS) {
    const dataset = snapshot.source.datasets.find(item => item.id === spec.id);
    if (dataset?.code !== spec.code || dataset.apiUrl !== queryUrl(spec) || !/^\d{4}-\d{2}-\d{2}$/.test(dataset.updated)) fail(`Fonte non valida: ${spec.id}`);
  }
  officialEnergyUrl(snapshot.source.oilBulletin.pageUrl);
  officialEnergyUrl(snapshot.source.oilBulletin.fileUrl);
  // I quattro casi, nell'ordine della pagina, con tutti gli anni della finestra.
  if (JSON.stringify(snapshot.cases.map(item => [item.id, item.code])) !== JSON.stringify(CASES.map(item => [item.id, item.code])))
    fail("Elenco dei casi cambiato");
  for (const item of snapshot.cases) {
    if (
      !contiguous(
        item.years.map(row => row.year),
        coverage.startYear,
        coverage.latestYear
      )
    )
      fail(`Anni incompleti per ${item.code}`);
    for (const row of item.years) {
      const values = [row.labourCost, row.gross, row.employeeContributions, row.incomeTax, row.familyAllowances, row.net];
      if (!values.every(value => Number.isFinite(value) && value >= 0) || !(row.net > 0) || row.labourCost < row.gross)
        fail(`Importi non validi per ${item.code} ${row.year}`);
      // Il netto pubblicato è lordo meno imposte e contributi più assegni: dal 2025 Eurostat vi
      // somma altri trasferimenti che non scompone. Si accetta la differenza se è positiva e
      // piccola rispetto al costo del lavoro; un salto più grande vuol dire che le voci sono cambiate.
      const residual = row.net - (row.gross - row.incomeTax - row.employeeContributions + row.familyAllowances);
      if (residual < -1 || residual > row.labourCost * 0.06) fail(`Netto incoerente con le voci per ${item.code} ${row.year}: ${residual.toFixed(2)}`);
    }
  }
  // La verifica incrociata: il cuneo ricalcolato dai redditi del single al 67% coincide con quello
  // pubblicato da Eurostat, che ha un decimale. Se non coincide, TOTAL non è il costo del lavoro.
  const low = snapshot.cases.find(item => item.id === "low");
  if (low === undefined) return fail("Caso al 67% mancante");
  for (const row of low.years) {
    const published = publishedWedge.get(row.year);
    if (published === undefined) fail(`Cuneo fiscale pubblicato mancante per il ${row.year}`);
    const computed = ((row.labourCost - row.gross + row.employeeContributions + row.incomeTax) / row.labourCost) * 100;
    if (published !== undefined && Math.abs(computed - published) > 0.06)
      fail(`Cuneo ricalcolato ${computed.toFixed(2)} diverso da quello pubblicato ${published} nel ${row.year}`);
  }
  if (
    !contiguous(
      snapshot.consumption.map(row => row.year),
      coverage.startYear,
      coverage.latestYear
    )
  )
    fail("Anni dei consumi incompleti");
  for (const row of snapshot.consumption) {
    const share = (row.vat + row.excise) / row.householdSpending;
    if (!(row.vat > 0 && row.excise > 0 && row.householdSpending > 0) || share < 0.08 || share > 0.3)
      fail(`Consumi non plausibili nel ${row.year}: quota ${share.toFixed(3)}`);
  }
  // Le voci della spesa stanno dentro il totale, e le pensioni dentro la protezione sociale.
  const { spending, countries } = snapshot;
  const parts = [spending.socialProtection, spending.health, spending.economy, spending.education, spending.debt];
  if (
    spending.year < 2024 ||
    ![...parts, spending.oldAge, spending.survivors].every(value => value > 0) ||
    parts.reduce((sum, value) => sum + value, 0) >= spending.total ||
    spending.oldAge + spending.survivors >= spending.socialProtection
  )
    fail(`Spesa pubblica per funzione non valida nel ${spending.year}`);
  if (countries.year !== coverage.latestYear || countries.eu.geo !== EU27 || JSON.stringify(countries.rows.map(row => row.geo)) !== JSON.stringify(COUNTRIES))
    fail("Elenco dei paesi non valido");
  for (const row of [countries.eu, ...countries.rows]) {
    const share = row.net / row.labourCost;
    if (!(row.labourCost > 0) || !(share > 0.3 && share < 0.95)) fail(`Stipendio netto non plausibile per ${row.geo}: ${share.toFixed(3)}`);
  }
  // L'Italia della classifica è il caso della pagina: stessa fonte, stesso anno, stessi importi.
  const italy = countries.rows.find(row => row.geo === "IT");
  const own = snapshot.cases.find(item => item.id === "average")?.years.find(row => row.year === countries.year);
  if (italy === undefined || italy.labourCost !== own?.labourCost || italy.net !== own.net) fail("L'Italia della classifica non è il caso della pagina");
  const fuelYears = snapshot.fuel.years;
  const firstFuel = fuelYears[0]?.year ?? 0;
  const lastFuel = fuelYears.at(-1)?.year ?? 0;
  if (
    firstFuel !== 2005 ||
    lastFuel < 2024 ||
    !contiguous(
      fuelYears.map(row => row.year),
      firstFuel,
      lastFuel
    )
  )
    fail("Anni della benzina incompleti");
  // Le medie dell'anno e l'ultima settimana passano la stessa prova delle settimane: un'accisa
  // implicita fuori dalla fascia vuol dire che i due prezzi della fonte non tornano con l'IVA.
  for (const row of fuelYears) {
    const excise = litreBreakdown(row.petrol, averageRateInYear(snapshot.rates.vatStandard, row.year)).excise;
    if (row.weeks < 40 || !(row.petrol.withTaxes > row.petrol.withoutTaxes && row.petrol.withoutTaxes > 0) || !excisePlausible(excise))
      fail(`Prezzi della benzina non validi nel ${row.year}: accisa implicita ${excise.toFixed(3)}`);
  }
  const { latest } = snapshot.fuel;
  if (
    latest.date !== snapshot.source.oilBulletin.latestWeek ||
    !(latest.petrol.withTaxes > latest.petrol.withoutTaxes) ||
    !excisePlausible(impliedExcise(latest.petrol, latest.date))
  )
    fail("Ultima settimana non valida");
  const yields = snapshot.bondYields;
  if (
    !contiguous(
      yields.map(row => row.year),
      START_YEAR,
      yields.at(-1)?.year ?? 0
    ) ||
    (yields.at(-1)?.year ?? 0) < 2024
  )
    fail("Rendimenti dei BTP incompleti");
  if (!yields.every(row => Number.isFinite(row.value) && row.value > -5 && row.value < 20)) fail("Rendimenti dei BTP non plausibili");
  for (const key of RATE_KEYS) {
    if (!ratesInOrder(snapshot.rates[key])) fail(`Aliquote non valide: ${key}`);
    for (const entry of snapshot.rates[key]) officialLegalUrl(entry.url);
  }
  const { laws } = snapshot.source;
  if (JSON.stringify(laws.map(law => law.id)) !== JSON.stringify(LAW_IDS) || laws.some(law => law.reference.trim() === "")) fail("Regole di legge non valide");
  for (const law of laws) officialLegalUrl(law.url);
}

// ---------------------------------------------------------------------------
// La sincronizzazione
// ---------------------------------------------------------------------------

export interface SyncEuroJourneyOptions {
  readonly output?: string;
  readonly fetchImpl?: FetchLike;
}

export async function syncEuroJourney({ output = OUTPUT, fetchImpl = fetch }: SyncEuroJourneyOptions = {}): Promise<EuroJourneySnapshot> {
  const csvByDataset: Record<string, string> = {};
  for (const spec of SOURCE_DATASETS) {
    csvByDataset[spec.id] = await (await fetchChecked(queryUrl(spec), eurostatCheck, fetchImpl)).text();
    console.log(`Eurostat: ${spec.code}`);
  }
  const page = await (await fetchChecked(OIL_BULLETIN_PAGE, officialEnergyUrl, fetchImpl)).text();
  const fileUrl = findHistoryFileUrl(page);
  console.log(`Bollettino petrolifero: ${fileUrl.href}`);
  const buffer = Buffer.from(await (await fetchChecked(fileUrl, officialEnergyUrl, fetchImpl)).arrayBuffer());
  const { earnings, taxWedge, taxes, consumption, spending, countries, bondYield } = csvByDataset;
  if (
    earnings === undefined ||
    taxWedge === undefined ||
    taxes === undefined ||
    consumption === undefined ||
    spending === undefined ||
    countries === undefined ||
    bondYield === undefined
  )
    throw new ScriptError("CSV Eurostat mancante");
  const { kept, dropped } = plausibleWeeks(readFuelWeeks(parseWorkbook(buffer)));
  // Le settimane scartate si dicono, con i loro prezzi: se un giorno fossero molte, il file è cambiato.
  for (const week of dropped)
    console.log(`Bollettino petrolifero: settimana del ${week.date} scartata (${week.petrol.withTaxes} con tasse, ${week.petrol.withoutTaxes} senza)`);
  const snapshot = buildSnapshot({
    csvByDataset: { earnings, taxWedge, taxes, consumption, spending, countries, bondYield },
    fuelWeeks: kept,
    oilBulletinFile: fileUrl.href
  });
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`, "utf8");
  await rename(temporary, output);
  console.log(
    `Il viaggio di un euro: redditi e consumi ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear}, benzina fino al ${snapshot.fuel.latest.date} → ${output}`
  );
  return snapshot;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  syncEuroJourney().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
