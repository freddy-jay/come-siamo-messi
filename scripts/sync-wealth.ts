import { mkdir, writeFile, rename } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { OfficialHostError, ScriptError, SnapshotShapeError } from "./errors.ts";

const DEFAULT_OUTPUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/wealth.json");

// Fonte esterna dichiarata: non proviene da BDAP. La Banca d'Italia pubblica i
// Conti distributivi sulla ricchezza delle famiglie italiane (Distributional
// Wealth Accounts, DWA): conti trimestrali che ripartiscono la ricchezza dei
// conti patrimoniali nazionali per decile di ricchezza netta famigliare,
// integrando l'indagine campionaria HFCS con i totali di contabilità nazionale,
// secondo la metodologia concordata nel Sistema europeo di banche centrali.
// La Banca pubblica un unico file Excel con tutte le serie: lo scarichiamo,
// lo leggiamo senza dipendenze esterne e ne estraiamo le serie che servono.
const INDEX_URL = "https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html";
export const OFFICIAL_HOST = /(^|\.)bancaditalia\.it$/i;

// Gli strumenti come compaiono nelle chiavi serie DWA (posizione 7 della chiave).
export const INSTRUMENTS = {
  NWA: "netWealth",
  F_NNA: "totalAssetsOrLiabilities", // A = attività, L = passività
  NUN: "housing",
  F2M: "deposits",
  F3: "debtSecurities",
  F511: "listedShares",
  F52: "fundShares",
  F62: "insurance",
  F51M: "financialBusiness",
  NUB: "nonFinancialBusiness",
  F4B: "mortgages",
  F4X: "otherDebt"
} as const;

// Il codice dello strumento nella chiave DWA: solo quelli sopra sono ammessi.
export type InstrumentCode = keyof typeof INSTRUMENTS;

// Il lato della posizione nella chiave DWA: attività, passività, netto.
export type DwaSide = "A" | "L" | "N";

export const GROUPS = [
  { key: "b50", code: "B50", label: "La metà meno ricca", fromPercentile: 0, toPercentile: 50 },
  { key: "d6", code: "D6", label: "Sesto decile", fromPercentile: 50, toPercentile: 60 },
  { key: "d7", code: "D7", label: "Settimo decile", fromPercentile: 60, toPercentile: 70 },
  { key: "d8", code: "D8", label: "Ottavo decile", fromPercentile: 70, toPercentile: 80 },
  { key: "d9", code: "D9", label: "Nono decile", fromPercentile: 80, toPercentile: 90 },
  { key: "d10", code: "D10", label: "Il 10% più ricco", fromPercentile: 90, toPercentile: 100 }
] as const;

export type WealthGroupKey = (typeof GROUPS)[number]["key"];
export type WealthGroupCode = (typeof GROUPS)[number]["code"];

// Soglie ufficiali dei decili di ricchezza netta: il valore alla base di ogni
// gruppo. D6 parte dal 50° percentile (è la mediana), D10 dal 90°; i quintili
// Q2 e Q3 coprono il 20° e il 40°. Q4 e Q5 duplicano D7 e D9 e non servono.
export type ThresholdCode = "Q2" | "Q3" | "D6" | "D7" | "D8" | "D9" | "D10";

// ---------------------------------------------------------------------------
// La forma dello snapshot scritto in public/data/wealth.json
// ---------------------------------------------------------------------------

// I campi numerici sono nullabili perché il file della Banca d'Italia può non
// pubblicare una voce in un certo anno: nello snapshot attuale non capita mai,
// ma il tipo dice quello che il codice sa produrre.

export interface WealthSource {
  readonly label: string;
  readonly note: string;
  readonly url: string;
  readonly fileUrl: string | null;
  readonly retrievedAt: string;
}

export interface WealthCoverage {
  readonly startYear: number;
  readonly latestYear: number;
  readonly latestQuarter: number | null;
  readonly note: string;
}

export interface WealthPerHousehold {
  readonly netWealth: number | null;
  readonly housing: number | null;
  readonly deposits: number | null;
}

export interface WealthSeriesRow {
  readonly year: number;
  readonly quarter: number | null;
  readonly netWealth: number | null;
  readonly totalAssets: number | null;
  readonly totalLiabilities: number | null;
  readonly housing: number | null;
  readonly deposits: number | null;
  readonly debtSecurities: number | null;
  readonly listedShares: number | null;
  readonly fundShares: number | null;
  readonly insurance: number | null;
  readonly financialBusiness: number | null;
  readonly nonFinancialBusiness: number | null;
  readonly mortgages: number | null;
  readonly otherDebt: number | null;
  readonly perHousehold: WealthPerHousehold;
  readonly meanWealth: number | null;
  readonly medianWealth: number | null;
  readonly gini: number | null;
  readonly top5Share: number | null;
  readonly top10Share: number | null;
  readonly bottom50Share: number | null;
  readonly households: number | null;
}

// La riga delle soglie appena costruita: una soglia può mancare.
export interface WealthThresholdsDraftRow {
  readonly year: number;
  readonly p20: number | null;
  readonly p40: number | null;
  readonly p50: number | null;
  readonly p60: number | null;
  readonly p70: number | null;
  readonly p80: number | null;
  readonly p90: number | null;
}

// La riga che finisce nello snapshot: solo gli anni con tutte e sette le soglie.
export interface WealthThresholdsRow {
  readonly year: number;
  readonly p20: number;
  readonly p40: number;
  readonly p50: number;
  readonly p60: number;
  readonly p70: number;
  readonly p80: number;
  readonly p90: number;
}

export interface WealthGroupPerHousehold {
  readonly netWealth: number | null;
  readonly totalAssets: number | null;
  readonly totalLiabilities: number | null;
  readonly housing: number | null;
  readonly deposits: number | null;
  readonly debtSecurities: number | null;
  readonly listedShares: number | null;
  readonly fundShares: number | null;
  readonly insurance: number | null;
  readonly financialBusiness: number | null;
  readonly nonFinancialBusiness: number | null;
  readonly mortgages: number | null;
  readonly otherDebt: number | null;
}

export interface WealthGroupYear {
  readonly year: number;
  readonly shareOfNetWealth: number | null;
  readonly perHousehold: WealthGroupPerHousehold;
}

export interface WealthGroup {
  readonly key: WealthGroupKey;
  readonly label: string;
  readonly fromPercentile: number;
  readonly toPercentile: number;
  readonly years: readonly WealthGroupYear[];
}

export interface WealthSnapshot {
  readonly source: WealthSource;
  readonly coverage: WealthCoverage;
  readonly series: readonly WealthSeriesRow[];
  readonly thresholds: readonly WealthThresholdsRow[];
  readonly groups: readonly WealthGroup[];
}

// Il controllo legge solo questi campi: cosi' i test possono verificarlo con
// righe minime, senza costruire uno snapshot intero.
export interface WealthSeriesCheckRow {
  readonly year: number;
  readonly netWealth: number | null;
  readonly totalAssets: number | null;
  readonly totalLiabilities: number | null;
  readonly medianWealth: number | null;
}

export interface WealthGroupYearCheck {
  readonly year: number;
  readonly shareOfNetWealth: number | null;
}

export interface WealthGroupCheck {
  readonly years: readonly WealthGroupYearCheck[];
}

export interface WealthSnapshotCheck {
  readonly series: readonly WealthSeriesCheckRow[];
  readonly thresholds: readonly WealthThresholdsRow[];
  readonly groups: readonly WealthGroupCheck[];
}

// ---------------------------------------------------------------------------
// Lettura del file .xlsx
// ---------------------------------------------------------------------------

// Un gruppo di cattura di una regex che ha gia' trovato la corrispondenza: se manca,
// il formato della fonte e' cambiato e lo script si ferma invece di inventare un dato.
function captureGroup(match: RegExpMatchArray, index: number): string {
  const value = match[index];
  if (value === undefined) throw new ScriptError(`Gruppo di cattura ${index} mancante: il formato della fonte e' cambiato`);
  return value;
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_match: string, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&");
}

interface ZipEntry {
  readonly method: number;
  readonly compressedSize: number;
  readonly localOffset: number;
}

export interface ZipArchive {
  read(name: string): string;
}

// Un file .xlsx è un archivio ZIP di file XML: leggiamo la central directory
// in coda all'archivio e decomprimiamo le sole voci che servono (deflate raw).
export function readZipEntries(buffer: Buffer): ZipArchive {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new ScriptError("Archivio ZIP non riconosciuto: manca la end of central directory");
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map<string, ZipEntry>();
  for (let i = 0; i < count; i += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new ScriptError("Voce della central directory non riconosciuta");
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    entries.set(name, { method, compressedSize, localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return {
    read(name: string): string {
      const entry = entries.get(name);
      if (!entry) throw new ScriptError(`Voce mancante nell'archivio: ${name}`);
      if (buffer.readUInt32LE(entry.localOffset) !== 0x04034b50) throw new ScriptError(`Intestazione locale non valida per ${name}`);
      const nameLength = buffer.readUInt16LE(entry.localOffset + 26);
      const extraLength = buffer.readUInt16LE(entry.localOffset + 28);
      const start = entry.localOffset + 30 + nameLength + extraLength;
      const raw = buffer.subarray(start, start + entry.compressedSize);
      if (entry.method === 0) return raw.toString("utf8");
      if (entry.method === 8) return inflateRawSync(raw).toString("utf8");
      throw new ScriptError(`Metodo di compressione non gestito (${entry.method}) per ${name}`);
    }
  };
}

function parseSharedStrings(xml: string): string[] {
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(match => {
    const texts = [...captureGroup(match, 1).matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(part => decodeXml(captureGroup(part, 1)));
    return texts.join("");
  });
}

function columnIndex(letters: string): number {
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

// Una cella vale il suo testo oppure null; le colonne saltate restano buchi.
export type SheetCell = string | null;
export type SheetRows = SheetCell[][];
export type Workbook = Map<string, SheetRows>;

function parseSheetRows(xml: string, sharedStrings: readonly string[]): SheetRows {
  const rows: SheetRows = [];
  for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: SheetCell[] = [];
    for (const cell of captureGroup(row, 1).matchAll(/<c\s+([^>]*?)\/?>(?:([\s\S]*?)<\/c>)?/g)) {
      const attrs = new Map([...captureGroup(cell, 1).matchAll(/(\w+)="([^"]*)"/g)].map((m): [string, string] => [captureGroup(m, 1), captureGroup(m, 2)]));
      const body = cell[2] ?? "";
      const reference = attrs.get("r");
      const ref = reference === undefined ? null : /^([A-Z]+)\d+$/.exec(reference);
      if (!ref) continue;
      const type = attrs.get("t");
      let value: SheetCell = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? null;
      if (type === "s" && value !== null) value = sharedStrings[Number(value)] ?? null;
      else if (type === "inlineStr") value = decodeXml(/<t[^>]*>([\s\S]*?)<\/t>/.exec(body)?.[1] ?? "");
      else if (value !== null && type !== "str") value = decodeXml(value);
      cells[columnIndex(captureGroup(ref, 1))] = value;
    }
    rows.push(cells);
  }
  return rows;
}

// Restituisce le righe di ogni foglio, indicizzate per nome foglio.
export function parseWorkbook(buffer: Buffer): Workbook {
  const zip = readZipEntries(buffer);
  const sharedStrings = parseSharedStrings(zip.read("xl/sharedStrings.xml"));
  const workbook = zip.read("xl/workbook.xml");
  const rels = zip.read("xl/_rels/workbook.xml.rels");
  const targets = new Map(
    [...rels.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/>/g)].map((m): [string, string] => [captureGroup(m, 1), captureGroup(m, 2)])
  );
  const sheets: Workbook = new Map();
  for (const sheet of workbook.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/>/g)) {
    const target = targets.get(captureGroup(sheet, 2));
    if (!target) continue;
    sheets.set(decodeXml(captureGroup(sheet, 1)), parseSheetRows(zip.read(`xl/${target.replace(/^\//, "")}`), sharedStrings));
  }
  return sheets;
}

// ---------------------------------------------------------------------------
// Dalle righe del foglio alle serie annuali
// ---------------------------------------------------------------------------

interface QuarterValue {
  readonly quarter: number;
  readonly value: number;
}

interface QuarterColumn {
  readonly index: number;
  readonly year: number;
  readonly quarter: number;
}

// Per ogni chiave serie DWA, un valore per anno con il trimestre da cui viene.
export type DwaSeries = Map<string, Map<number, QuarterValue>>;

// Le colonne dati hanno intestazioni "2010 Q4" … "2025 Q4": per ogni serie
// teniamo un valore per anno, l'ultimo trimestre disponibile di quell'anno.
function seriesByKey(rows: SheetRows): DwaSeries {
  const header = rows[0] ?? [];
  const quarters: QuarterColumn[] = [];
  header.forEach((label, index) => {
    const match = typeof label === "string" ? /^(\d{4})\s*Q([1-4])$/.exec(label) : null;
    if (match) quarters.push({ index, year: Number(captureGroup(match, 1)), quarter: Number(captureGroup(match, 2)) });
  });
  if (!quarters.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Nessuna colonna trimestrale riconosciuta nel foglio");
  const map: DwaSeries = new Map();
  for (const row of rows.slice(1)) {
    const key = row[5];
    if (!key?.startsWith("DWA.")) continue;
    const values = new Map<number, QuarterValue>();
    for (const { index, year, quarter } of quarters) {
      const cell = row[index];
      const value = typeof cell === "string" ? Number.parseFloat(cell) : Number.NaN;
      if (!Number.isFinite(value)) continue;
      const current = values.get(year);
      if (!current || quarter > current.quarter) values.set(year, { quarter, value });
    }
    map.set(key, values);
  }
  return map;
}

function yearsOf(series: DwaSeries): number[] {
  const years = new Set<number>();
  for (const values of series.values()) for (const year of values.keys()) years.add(year);
  return [...years].sort((left, right) => left - right);
}

// Nel file le passività hanno segno negativo: le riportiamo sempre in positivo,
// così "mutui" e "altri debiti" sono importi e il segno lo mette il testo.
function pick(series: DwaSeries, key: string, year: number): number | null {
  const value = series.get(key)?.get(year)?.value ?? null;
  if (value === null) return null;
  return key.startsWith("DWA.Q.IT.S14.L.") ? Math.abs(value) : value;
}

const round = (value: number | null): number | null => (value === null ? null : Math.round(value));
const round1 = (value: number | null): number | null => (value === null ? null : Math.round(value * 10) / 10);

// Un anno entra fra le soglie solo se il file pubblica tutti e sette i percentili.
function hasEveryThreshold(row: WealthThresholdsDraftRow): row is WealthThresholdsRow {
  return row.p20 !== null && row.p40 !== null && row.p50 !== null && row.p60 !== null && row.p70 !== null && row.p80 !== null && row.p90 !== null;
}

export interface BuildSnapshotOptions {
  readonly fileUrl?: string | null;
  readonly retrievedAt?: string;
}

export function buildSnapshot(sheets: Workbook, { fileUrl = null, retrievedAt = new Date().toISOString() }: BuildSnapshotOptions = {}): WealthSnapshot {
  const indicators = seriesByKey(sheets.get("1_indicatori") ?? []);
  const totals = seriesByKey(sheets.get("2_totali") ?? []);
  const byDecile = seriesByKey(sheets.get("3_per_decile_ricchezza") ?? []);
  const thresholdRows = seriesByKey(sheets.get("6_threshold_decili") ?? []);

  const years = yearsOf(totals);
  const startYear = years[0];
  if (startYear === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Nessun anno estratto dal foglio dei totali");

  const totalKey = (side: DwaSide, instrument: InstrumentCode): string => `DWA.Q.IT.S14.${side}.LE.${instrument}._Z.EUR.S.N`;
  const perHouseholdKey = (side: DwaSide, instrument: InstrumentCode): string => `DWA.Q.IT.S14.${side}.LE.${instrument}._Z.EUR_R_NH.S.N`;
  const decileKey = (side: DwaSide, instrument: InstrumentCode, code: WealthGroupCode): string => `DWA.Q.IT.S14.${side}.LE.${instrument}.${code}.EUR_R_NH.S.N`;

  const series: WealthSeriesRow[] = years.map(year => {
    const quarter = totals.get(totalKey("N", "NWA"))?.get(year)?.quarter ?? null;
    const millions = (key: string): number | null => {
      const value = pick(totals, key, year);
      return value === null ? null : round(value * 1e6);
    };
    const thousands = (key: string): number | null => {
      const value = pick(totals, key, year);
      return value === null ? null : round(value * 1e3);
    };
    const netWealth = millions(totalKey("N", "NWA"));
    const perHouseholdNet = thousands(perHouseholdKey("N", "NWA"));
    const row: WealthSeriesRow = {
      year,
      quarter,
      netWealth,
      totalAssets: millions(totalKey("A", "F_NNA")),
      totalLiabilities: millions(totalKey("L", "F_NNA")),
      housing: millions(totalKey("A", "NUN")),
      deposits: millions(totalKey("A", "F2M")),
      debtSecurities: millions(totalKey("A", "F3")),
      listedShares: millions(totalKey("A", "F511")),
      fundShares: millions(totalKey("A", "F52")),
      insurance: millions(totalKey("A", "F62")),
      financialBusiness: millions(totalKey("A", "F51M")),
      nonFinancialBusiness: millions(totalKey("A", "NUB")),
      mortgages: millions(totalKey("L", "F4B")),
      otherDebt: millions(totalKey("L", "F4X")),
      perHousehold: {
        netWealth: perHouseholdNet,
        housing: thousands(perHouseholdKey("A", "NUN")),
        deposits: thousands(perHouseholdKey("A", "F2M"))
      },
      meanWealth: round(pick(indicators, "DWA.Q.IT.S14.N.LE.NWA._Z.EUR_MN.S.N", year)),
      medianWealth: round(pick(indicators, "DWA.Q.IT.S14.N.LE.NWA._Z.EUR_MD.S.N", year)),
      gini: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA._Z.GI.S.N", year)),
      top5Share: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA.T5.PT.S.N", year)),
      top10Share: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA.T10.PT.S.N", year)),
      bottom50Share: round1(pick(indicators, "DWA.Q.IT.S14._Z._Z.NWA.B50.PT.S.N", year)),
      // Numero di famiglie ricavato dal rapporto tra totale e valore per famiglia:
      // è un calcolo del portale, non una serie pubblicata nel file.
      households: netWealth && perHouseholdNet ? round(netWealth / perHouseholdNet) : null
    };
    return row;
  });

  // Q2 e Q3 sono i quintili che coprono il 20° e il 40° percentile, D6…D10 i decili
  // dal 50° al 90°: il nome del campo dice il percentile, il codice dice la chiave DWA.
  const thresholdValue = (code: ThresholdCode, year: number): number | null => {
    const value = pick(thresholdRows, `DWA.Q.IT.S14.N.TH.NWA.${code}.EUR.S.N`, year);
    return value === null ? null : round(value * 1e3);
  };

  const thresholds: WealthThresholdsRow[] = years
    .map(year => ({
      year,
      p20: thresholdValue("Q2", year),
      p40: thresholdValue("Q3", year),
      p50: thresholdValue("D6", year),
      p60: thresholdValue("D7", year),
      p70: thresholdValue("D8", year),
      p80: thresholdValue("D9", year),
      p90: thresholdValue("D10", year)
    }))
    .filter(hasEveryThreshold);

  const groups: WealthGroup[] = GROUPS.map(group => ({
    key: group.key,
    label: group.label,
    fromPercentile: group.fromPercentile,
    toPercentile: group.toPercentile,
    years: years
      .map(year => {
        const total = pick(byDecile, `DWA.Q.IT.S14.N.LE.NWA.${group.code}.EUR.S.N`, year);
        const netWealthAll = pick(totals, totalKey("N", "NWA"), year);
        const perDecile = (side: DwaSide, instrument: InstrumentCode): number | null => {
          const value = pick(byDecile, decileKey(side, instrument, group.code), year);
          return value === null ? null : round(value * 1e3);
        };
        // Attività e passività totali: quando il file non pubblica la voce contano zero,
        // perché il totale è una somma, non un dato che può restare in bianco.
        const perDecileTotal = (side: DwaSide): number | null => round((pick(byDecile, decileKey(side, "F_NNA", group.code), year) ?? 0) * 1e3);
        return {
          year,
          shareOfNetWealth: total !== null && netWealthAll ? round1((total / netWealthAll) * 100) : null,
          perHousehold: {
            netWealth: perDecile("N", "NWA"),
            totalAssets: perDecileTotal("A"),
            totalLiabilities: perDecileTotal("L"),
            housing: perDecile("A", "NUN"),
            deposits: perDecile("A", "F2M"),
            debtSecurities: perDecile("A", "F3"),
            listedShares: perDecile("A", "F511"),
            fundShares: perDecile("A", "F52"),
            insurance: perDecile("A", "F62"),
            financialBusiness: perDecile("A", "F51M"),
            nonFinancialBusiness: perDecile("A", "NUB"),
            mortgages: perDecile("L", "F4B"),
            otherDebt: perDecile("L", "F4X")
          }
        };
      })
      .filter(row => row.perHousehold.netWealth !== null)
  }));

  const latest = series.at(-1);
  if (latest === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Nessun anno estratto dal foglio dei totali");
  const snapshot: WealthSnapshot = {
    source: {
      label: "Banca d'Italia · Conti distributivi sulla ricchezza delle famiglie italiane (DWA)",
      note: "Serie esterna dichiarata: non proviene da BDAP. La Banca d'Italia ripartisce la ricchezza dei conti patrimoniali nazionali per decile di ricchezza netta famigliare, integrando l'indagine campionaria europea HFCS con i totali di contabilità nazionale (metodologia concordata nel Sistema europeo di banche centrali). Statistiche classificate dalla fonte come sperimentali.",
      url: INDEX_URL,
      fileUrl,
      retrievedAt
    },
    coverage: {
      startYear,
      latestYear: latest.year,
      latestQuarter: latest.quarter,
      note: "Per ogni anno usiamo l'ultimo trimestre pubblicato: il quarto, salvo l'anno più recente se la serie si ferma prima."
    },
    series,
    thresholds,
    groups
  };
  validateSnapshot(snapshot);
  return snapshot;
}

export function validateSnapshot(snapshot: WealthSnapshotCheck): void {
  const { series, thresholds, groups } = snapshot;
  if (!series.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Snapshot senza serie");
  const sortedYears = series.map(row => row.year);
  if (new Set(sortedYears).size !== sortedYears.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Anni duplicati nella serie");
  for (const row of series) {
    if (row.netWealth === null || row.totalAssets === null || row.totalLiabilities === null) continue;
    const identity = Math.abs(row.totalAssets - row.totalLiabilities - row.netWealth);
    if (identity / row.netWealth > 0.005) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Identità attività−passività≠ricchezza netta violata nel ${row.year}`);
  }
  for (const row of thresholds) {
    // Le soglie devono crescere col percentile: ogni valore va confrontato col precedente.
    [row.p20, row.p40, row.p50, row.p60, row.p70, row.p80, row.p90].reduce((previous, current) => {
      if (current <= previous) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Soglie non crescenti nel ${row.year}`);
      return current;
    });
    const median = series.find(item => item.year === row.year)?.medianWealth;
    if (median && Math.abs(row.p50 - median) / median > 0.02)
      throw new SnapshotShapeError(DEFAULT_OUTPUT, `La soglia del 50° percentile non coincide con la mediana nel ${row.year}`);
  }
  for (const row of series) {
    const shares = groups
      .map(group => group.years.find(item => item.year === row.year)?.shareOfNetWealth)
      .filter((value): value is number => value !== null && value !== undefined);
    if (groups.length && shares.length === groups.length) {
      const sum = shares.reduce((total, value) => total + value, 0);
      if (Math.abs(sum - 100) > 1.5) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Le quote dei gruppi non sommano a 100 nel ${row.year} (${sum})`);
    }
  }
}

// Il corpo della risposta si legge come testo o come byte: il lettore lo dice al
// chiamante, cosi' i tentativi ripetuti coprono anche la lettura del corpo.
type BodyReader<T> = (response: Response) => Promise<T>;

const readText: BodyReader<string> = response => response.text();
const readBuffer: BodyReader<Buffer> = async response => Buffer.from(await response.arrayBuffer());

async function fetchOfficial<T>(url: string, readBody: BodyReader<T>): Promise<T> {
  const parsed = new URL(url);
  if (!OFFICIAL_HOST.test(parsed.hostname)) throw new OfficialHostError(url, `Host non ufficiale rifiutato: ${parsed.hostname}`);
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(parsed, {
        headers: { Accept: "*/*", "User-Agent": "come-siamo-messi/0.2" },
        signal: AbortSignal.timeout(60_000)
      });
      if (!response.ok) throw new ScriptError(`HTTP ${response.status} da ${url}`);
      return await readBody(response);
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise<void>(resolvePromise => {
        setTimeout(resolvePromise, attempt * 800);
      });
    }
  }
}

// Il nome del file cambia a ogni trimestre (…2010q4-2025q4.xlsx): lo ricaviamo
// dalla pagina ufficiale invece di fissarlo nel codice.
export function findWorkbookUrl(html: string): string {
  const matches = [...html.matchAll(/href=['"]\s*([^'"]*Conti-Distributivi-della-Ricchezza[^'"]*?\.xlsx)\s*['"]/gi)].map(match =>
    captureGroup(match, 1).trim()
  );
  const stamp = (url: string): number => {
    const period = /(\d{4})q([1-4])\.xlsx$/i.exec(url);
    return period ? Number(captureGroup(period, 1)) * 10 + Number(captureGroup(period, 2)) : 0;
  };
  matches.sort((left, right) => stamp(right) - stamp(left));
  const latest = matches[0];
  if (latest === undefined) throw new ScriptError("Nessun file dei Conti distributivi trovato nella pagina ufficiale");
  return new URL(latest, INDEX_URL).href;
}

export interface SyncWealthOptions {
  readonly output?: string;
}

export async function syncWealth({ output = DEFAULT_OUTPUT }: SyncWealthOptions = {}): Promise<WealthSnapshot> {
  console.log("Lettura della pagina Banca d'Italia sui conti distributivi…");
  const fileUrl = findWorkbookUrl(await fetchOfficial(INDEX_URL, readText));
  console.log(`Scarico ${fileUrl}…`);
  const buffer = await fetchOfficial(fileUrl, readBuffer);
  const snapshot = buildSnapshot(parseWorkbook(buffer), { fileUrl });

  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`);
  await rename(temporary, output);
  console.log(`Ricchezza delle famiglie scritta in ${output}: ${snapshot.coverage.startYear}–${snapshot.coverage.latestYear}.`);
  return snapshot;
}

const entryPath = process.argv[1];
const isDirectRun = entryPath !== undefined && entryPath !== "" && import.meta.url === pathToFileURL(resolve(entryPath)).href;
if (isDirectRun) {
  syncWealth().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
