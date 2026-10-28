import { mkdir, writeFile, rename } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type {
  WealthAgeGroup,
  WealthAgeKey,
  WealthAgeSurvey,
  WealthGroup,
  WealthGroupPerHousehold,
  WealthGroupYear,
  WealthSeriesRow,
  WealthSnapshot,
  WealthThresholdsRow
} from "../src/site/types.ts";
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

// I gruppi di decili come li pubblica il file DWA. Il satisfies lega key all'unione
// condivisa in src/site/types.ts: aggiungere un gruppo qui senza dichiararlo là non
// compila, così le due liste non possono divergere.
export const GROUPS = [
  { key: "b50", code: "B50", label: "La metà meno ricca", fromPercentile: 0, toPercentile: 50 },
  { key: "d6", code: "D6", label: "Sesto decile", fromPercentile: 50, toPercentile: 60 },
  { key: "d7", code: "D7", label: "Settimo decile", fromPercentile: 60, toPercentile: 70 },
  { key: "d8", code: "D8", label: "Ottavo decile", fromPercentile: 70, toPercentile: 80 },
  { key: "d9", code: "D9", label: "Nono decile", fromPercentile: 80, toPercentile: 90 },
  { key: "d10", code: "D10", label: "Il 10% più ricco", fromPercentile: 90, toPercentile: 100 }
] as const satisfies readonly (Omit<WealthGroup, "years"> & { readonly code: string })[];

export type WealthGroupCode = (typeof GROUPS)[number]["code"];

// Soglie ufficiali dei decili di ricchezza netta: il valore alla base di ogni
// gruppo. D6 parte dal 50° percentile (è la mediana), D10 dal 90°; i quintili
// Q2 e Q3 coprono il 20° e il 40°. Q4 e Q5 duplicano D7 e D9 e non servono.
export type ThresholdCode = "Q2" | "Q3" | "D6" | "D7" | "D8" | "D9" | "D10";

// ---------------------------------------------------------------------------
// I tipi di lavorazione
// ---------------------------------------------------------------------------

// La forma dello snapshot scritto in public/data/wealth.json è dichiarata una volta sola,
// in src/site/types.ts, e questo script la importa. I campi nullabili di là sono
// esattamente quelli che il codice qui sotto sa produrre: il file della Banca d'Italia può
// non pubblicare una voce in un certo anno, e allora si scrive null invece di uno zero
// inventato. Qui restano solo le forme intermedie, quelle che non arrivano al file.

// La riga delle soglie appena costruita: una soglia può mancare, e l'anno entra nello
// snapshot solo se ci sono tutte e sette.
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

// Le voci per famiglia di un gruppo appena costruite: senza la ricchezza netta l'anno non
// entra nello snapshot, perciò WealthGroupPerHousehold la dichiara sempre presente.
export interface WealthGroupPerHouseholdDraft extends Omit<WealthGroupPerHousehold, "netWealth"> {
  readonly netWealth: number | null;
}

export interface WealthGroupYearDraft {
  readonly year: number;
  readonly shareOfNetWealth: number | null;
  readonly perHousehold: WealthGroupPerHouseholdDraft;
}

// Il controllo legge solo questi campi: così i test possono verificarlo con righe minime,
// senza costruire uno snapshot intero. Sono ritagli dei tipi condivisi, non una seconda
// dichiarazione della stessa forma.
export type WealthSeriesCheckRow = Pick<WealthSeriesRow, "year" | "netWealth" | "totalAssets" | "totalLiabilities" | "medianWealth">;

export type WealthGroupYearCheck = Pick<WealthGroupYear, "year" | "shareOfNetWealth">;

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

// Un gruppo di cattura di una regex che ha già trovato la corrispondenza: se manca,
// il formato della fonte è cambiato e lo script si ferma invece di inventare un dato.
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

// Un anno di un gruppo entra nello snapshot solo con la ricchezza netta per famiglia: è
// la voce su cui la pagina costruisce tutte le altre, e senza di lei la riga non dice
// nulla. Il predicato lo dimostra al compilatore, così WealthGroupPerHousehold può
// dichiararla sempre presente.
function hasGroupNetWealth(row: WealthGroupYearDraft): row is WealthGroupYear {
  return row.perHousehold.netWealth !== null;
}

// fileUrl è obbligatorio: syncWealth lo ricava sempre dalla pagina ufficiale prima di
// scaricare il foglio, e senza indirizzo lo snapshot non saprebbe citare la sua fonte.
// ageSurvey è la ricchezza per età dell'indagine sulle famiglie, letta da buildAgeSurvey su un
// altro file: viaggia nello stesso snapshot perché la legge la stessa pagina.
export interface BuildSnapshotOptions {
  readonly fileUrl: string;
  readonly ageSurvey: WealthAgeSurvey;
  readonly retrievedAt?: string;
}

export function buildSnapshot(sheets: Workbook, { fileUrl, ageSurvey, retrievedAt = new Date().toISOString() }: BuildSnapshotOptions): WealthSnapshot {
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
    // L'edizione con ultimo trimestre 2026 Q1 usa LE / EUR_T; le precedenti usavano
    // TH / EUR. Entrambe pubblicano le soglie in migliaia di euro. Leggiamo
    // solo il foglio delle soglie: altrove LE identifica anche livelli totali.
    const currentKey = `DWA.Q.IT.S14.N.LE.NWA.${code}.EUR_T.S.N`;
    const legacyKey = `DWA.Q.IT.S14.N.TH.NWA.${code}.EUR.S.N`;
    const value = pick(thresholdRows, thresholdRows.has(currentKey) ? currentKey : legacyKey, year);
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
        // perché il totale è una somma, non un dato che può restare in bianco. Il valore
        // in ingresso non è mai nullo, quindi nemmeno quello in uscita.
        const perDecileTotal = (side: DwaSide): number => Math.round((pick(byDecile, decileKey(side, "F_NNA", group.code), year) ?? 0) * 1e3);
        const draft: WealthGroupYearDraft = {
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
        return draft;
      })
      .filter(hasGroupNetWealth)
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
    groups,
    byAge: ageSurvey
  };
  validateSnapshot(snapshot);
  return snapshot;
}

export function validateSnapshot(snapshot: WealthSnapshotCheck): void {
  const { series, thresholds, groups } = snapshot;
  if (!series.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Snapshot senza serie");
  if (!thresholds.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Snapshot senza soglie di ricchezza: verificare le chiavi della fonte");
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

// ---------------------------------------------------------------------------
// La ricchezza per età: Indagine sui bilanci delle famiglie italiane (IBF)
// ---------------------------------------------------------------------------

// I conti distributivi non dividono le famiglie per età. Lo fa l'Indagine sui bilanci delle
// famiglie italiane, un'altra fonte della Banca d'Italia (stesso dominio, stesso controllo
// OFFICIAL_HOST): un'indagine campionaria fatta ogni due anni, con le tavole in un file Excel
// per edizione. Ne leggiamo quattro: T1 (quante famiglie per età), T15.2 (i limiti dei decimi
// di ricchezza netta), T16 (le famiglie di ogni età nei decimi) e T17 (la mediana per età).
// Le versioni «bis» delle tavole usano i pesi per il confronto con le edizioni prima del 2020:
// teniamo quelle con i pesi del nuovo disegno, come il fascicolo della Banca.
const SURVEY_INDEX_URL = "https://www.bancaditalia.it/pubblicazioni/indagine-famiglie/index.html";

// Le classi d'età del capofamiglia nell'ordine delle tavole, con il nome che la fonte scrive.
// Se la Banca cambia le classi, il sync si ferma qui invece di mettere numeri sotto il nome sbagliato.
export const AGE_CLASSES = [
  { key: "fino34", label: "fino a 34 anni" },
  { key: "35-44", label: "da 35 a 44 anni" },
  { key: "45-54", label: "da 45 a 54 anni" },
  { key: "55-64", label: "da 55 a 64 anni" },
  { key: "oltre64", label: "oltre 64 anni" }
] as const satisfies readonly { readonly key: WealthAgeKey; readonly label: string }[];

const ITALIAN_MONTHS = [
  "gennaio",
  "febbraio",
  "marzo",
  "aprile",
  "maggio",
  "giugno",
  "luglio",
  "agosto",
  "settembre",
  "ottobre",
  "novembre",
  "dicembre"
] as const;

// Il testo di una cella senza spazi agli estremi: le tavole ne lasciano, anche non separabili.
function cellText(cell: SheetCell | undefined): string {
  return (cell ?? "").replace(/\u00a0/g, " ").trim();
}

function surveySheet(sheets: Workbook, name: string): SheetRows {
  const rows = sheets.get(name);
  if (rows === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Tavole dell'indagine sulle famiglie senza il foglio ${name}`);
  return rows;
}

function surveyNumber(cell: SheetCell | undefined, where: string): number {
  const value = Number(cellText(cell));
  if (cellText(cell) === "" || !Number.isFinite(value)) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Valore non numerico in ${where}: «${cellText(cell)}»`);
  return value;
}

// Le righe della sezione «Età» di una tavola per caratteristiche del capofamiglia: la sezione
// comincia con la riga «Età» e finisce alla prima riga senza valori (la sezione dopo). Le righe
// tornano nell'ordine di AGE_CLASSES, e ogni classe deve esserci con il suo nome.
function ageRows(rows: SheetRows, sheet: string): readonly SheetCell[][] {
  const start = rows.findIndex(row => cellText(row[0]) === "Età");
  if (start < 0) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Nessuna sezione «Età» nel foglio ${sheet}`);
  const section: SheetCell[][] = [];
  for (const row of rows.slice(start + 1)) {
    if (cellText(row[1]) === "") break;
    section.push(row);
  }
  return AGE_CLASSES.map(ageClass => {
    const row = section.find(item => cellText(item[0]) === ageClass.label);
    if (row === undefined) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Classe d'età «${ageClass.label}» assente dal foglio ${sheet}`);
    return row;
  });
}

// La colonna di una tavola dal nome della sua intestazione, nella riga che comincia con «Modalità».
function columnOf(rows: SheetRows, sheet: string, heading: RegExp): number {
  const header = rows.find(row => cellText(row[0]).startsWith("Modalità"));
  const index = header?.findIndex(cell => heading.test(cellText(cell))) ?? -1;
  if (index < 1) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Colonna ${String(heading)} assente dal foglio ${sheet}`);
  return index;
}

export interface BuildAgeSurveyOptions {
  readonly url: string;
  readonly fileUrl: string;
  readonly retrievedAt?: string;
}

export function buildAgeSurvey(sheets: Workbook, { url, fileUrl, retrievedAt = new Date().toISOString() }: BuildAgeSurveyOptions): WealthAgeSurvey {
  // «Indagine sui bilanci delle famiglie italiane, Edizione 2022 (ultimo aggiornamento: ottobre 2025)»
  const title = cellText(surveySheet(sheets, "Indice")[0]?.[0]);
  const edition = /Edizione (\d{4})/.exec(title);
  const updated = /ultimo aggiornamento:\s*(\p{L}+)\s+(\d{4})/u.exec(title);
  if (!edition || !updated) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Edizione e aggiornamento non riconosciuti nell'indice delle tavole: «${title}»`);
  const month = ITALIAN_MONTHS.findIndex(name => name === captureGroup(updated, 1).toLowerCase());
  if (month < 0) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Mese dell'aggiornamento non riconosciuto: «${captureGroup(updated, 1)}»`);

  // T15.2: i limiti dei decimi. Le righe «fino al 1 decile» … «dall'8 al 9 decile» hanno il limite
  // superiore; «oltre il 9 decile» non ne ha.
  const t15 = surveySheet(sheets, "tav.T15");
  const deciles = t15.findIndex(row => cellText(row[0]).startsWith("Tav.T15.2"));
  if (deciles < 0) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Tavola T15.2 dei decimi di ricchezza netta assente");
  const boundRows = t15.slice(deciles).filter(row => cellText(row[0]).endsWith("decile") && !cellText(row[0]).startsWith("oltre"));
  const decileUpperBounds = boundRows.map((row, index) => surveyNumber(row[1], `tav.T15.2, decimo ${index + 1}`));

  const t17 = surveySheet(sheets, "tav.T17");
  const netColumn = columnOf(t17, "tav.T17", /^Ricchezza netta/);
  const total = t17.find(row => cellText(row[0]) === "Totale");
  const medianNetWealth = surveyNumber(total?.[netColumn], "tav.T17, Totale");

  // T16: la riga d'intestazione nomina i decimi dal secondo («dal 1 al 2 decile») al decimo
  // («oltre il 9 decile», nella colonna 10); il primo ha la cella vuota.
  const t16 = surveySheet(sheets, "tav.T16");
  if (!t16.some(row => cellText(row[10]) === "oltre il 9 decile" && cellText(row[2]) === "dal 1 al 2 decile"))
    throw new SnapshotShapeError(DEFAULT_OUTPUT, "Le colonne dei decimi della tavola T16 non sono più al loro posto");
  const t1 = surveySheet(sheets, "tav.T1");
  const householdColumn = columnOf(t1, "tav.T1", /^Famiglie/);
  const distribution = ageRows(t16, "tav.T16");
  const medians = ageRows(t17, "tav.T17");
  const households = ageRows(t1, "tav.T1");

  const groups: WealthAgeGroup[] = AGE_CLASSES.map((ageClass, index) => ({
    key: ageClass.key,
    label: ageClass.label,
    householdShare: surveyNumber(households[index]?.[householdColumn], `tav.T1, ${ageClass.label}`),
    medianNetWealth: surveyNumber(medians[index]?.[netColumn], `tav.T17, ${ageClass.label}`),
    decileShares: Array.from({ length: 10 }, (_, decile) => surveyNumber(distribution[index]?.[decile + 1], `tav.T16, ${ageClass.label}, decimo ${decile + 1}`))
  }));

  const survey: WealthAgeSurvey = {
    label: "Banca d'Italia · Indagine sui bilanci delle famiglie italiane (IBF)",
    note: "Serie esterna dichiarata: non proviene da BDAP. Indagine campionaria della Banca d'Italia: le famiglie intervistate dichiarano il loro patrimonio. Le classi d'età sono quelle del capofamiglia, il maggior percettore di reddito della famiglia. Fonte distinta dai conti distributivi (DWA), che riallineano l'indagine europea ai totali dei conti nazionali.",
    surveyYear: Number(captureGroup(edition, 1)),
    tablesUpdated: `${captureGroup(updated, 2)}-${String(month + 1).padStart(2, "0")}`,
    url,
    fileUrl,
    retrievedAt,
    medianNetWealth,
    decileUpperBounds,
    groups
  };
  validateAgeSurvey(survey);
  return survey;
}

export function validateAgeSurvey(survey: Pick<WealthAgeSurvey, "medianNetWealth" | "decileUpperBounds" | "groups">): void {
  const { medianNetWealth, decileUpperBounds, groups } = survey;
  if (decileUpperBounds.length !== 9) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Attesi 9 limiti dei decimi, trovati ${decileUpperBounds.length}`);
  decileUpperBounds.reduce((previous, current) => {
    if (current <= previous) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Limiti dei decimi di ricchezza non crescenti");
    return current;
  });
  // Il quinto limite è la mediana: la tavola T15.2 e la tavola T17 devono dire lo stesso numero.
  const fifth = decileUpperBounds[4] ?? Number.NaN;
  if (Math.abs(fifth - medianNetWealth) / medianNetWealth > 0.01)
    throw new SnapshotShapeError(DEFAULT_OUTPUT, `Il limite del quinto decimo (${fifth}) non coincide con la mediana (${medianNetWealth})`);
  if (groups.length !== AGE_CLASSES.length) throw new SnapshotShapeError(DEFAULT_OUTPUT, "Classi d'età mancanti nell'indagine sulle famiglie");
  const households = groups.reduce((sum, group) => sum + group.householdShare, 0);
  if (Math.abs(households - 100) > 0.5) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Le quote di famiglie per età sommano a ${households}, non a 100`);
  for (const group of groups) {
    if (group.decileShares.length !== 10) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Attesi 10 decimi per «${group.label}»`);
    if (group.decileShares.some(share => share < 0 || share > 100)) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Quota fuori scala per «${group.label}»`);
    const sum = group.decileShares.reduce((total, share) => total + share, 0);
    if (Math.abs(sum - 100) > 0.5) throw new SnapshotShapeError(DEFAULT_OUTPUT, `I decimi di «${group.label}» sommano a ${sum}, non a 100`);
    if (group.medianNetWealth <= 0) throw new SnapshotShapeError(DEFAULT_OUTPUT, `Mediana non positiva per «${group.label}»`);
  }
}

// L'edizione più recente dell'indagine dalla pagina che le elenca (…/bil-fam2022/index.html).
export function findSurveyEditionUrl(html: string): string {
  const editions = [...html.matchAll(/href=['"]\s*([^'"]*\/bil-fam(\d{4})\/index\.html)\s*['"]/gi)].map(match => ({
    path: captureGroup(match, 1).trim(),
    year: Number(captureGroup(match, 2))
  }));
  editions.sort((left, right) => right.year - left.year);
  const latest = editions[0];
  if (latest === undefined) throw new ScriptError("Nessuna edizione dell'indagine sui bilanci delle famiglie trovata nella pagina ufficiale");
  return new URL(latest.path, SURVEY_INDEX_URL).href;
}

// Le tavole dell'edizione: il collegamento della pagina va a capo prima delle virgolette.
export function findSurveyTablesUrl(html: string, editionUrl: string): string {
  const match = /href=['"]\s*([^'"]*tavole_cross_section\.xlsx)\s*['"]/i.exec(html);
  if (!match) throw new ScriptError(`Nessun file delle tavole nella pagina dell'edizione ${editionUrl}`);
  return new URL(captureGroup(match, 1).trim(), editionUrl).href;
}

// Il corpo della risposta si legge come testo o come byte: il lettore lo dice al
// chiamante, così i tentativi ripetuti coprono anche la lettura del corpo.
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
  console.log("Lettura della pagina Banca d'Italia sull'indagine sui bilanci delle famiglie…");
  const editionUrl = findSurveyEditionUrl(await fetchOfficial(SURVEY_INDEX_URL, readText));
  const tablesUrl = findSurveyTablesUrl(await fetchOfficial(editionUrl, readText), editionUrl);
  console.log(`Scarico ${tablesUrl}…`);
  const ageSurvey = buildAgeSurvey(parseWorkbook(await fetchOfficial(tablesUrl, readBuffer)), { url: editionUrl, fileUrl: tablesUrl });
  const snapshot = buildSnapshot(parseWorkbook(buffer), { fileUrl, ageSurvey });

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
