// Costruisce public/data/income.json a partire dalle statistiche sulle dichiarazioni dei
// redditi del Dipartimento delle Finanze: due CSV ufficiali (distribuzione per classe di
// reddito ed età, totali per età) diventano uno snapshot validato e scritto in modo
// atomico, cioè su un file temporaneo poi rinominato.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isIncomeSnapshot, type IncomeBand, type IncomeGroup, type IncomeSnapshot } from "../src/site/types.ts";
import { OfficialHostError, ScriptError, SnapshotShapeError } from "./errors.ts";
import { fetchOfficialBody, readText } from "./official-fetch.ts";

export const SOURCES = {
  distribution: "https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/cla_anno_calcolo_irpef_2025.csv?d=1615465800",
  ageTotals: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?aggiornato=1615465800&export=3&tree=2025AAPFTOT0104",
  catalog:
    "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?export=0&media=media&opendata=yes&page=1&personalizza=no&search_class%5B0%5D=cETA",
  methodology: "https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/analisi_dati_2024_irpef.pdf"
} as const;
// La chiave di una fonte deriva da SOURCES, non da un elenco scritto a mano accanto:
// un elenco parallelo non è controllato dal compilatore e una quinta fonte aggiunta qui
// sopra resterebbe fuori dalla validazione, cioè fuori dal controllo dell'host ufficiale.
type SourceKey = keyof typeof SOURCES;
function isSourceKey(key: string): key is SourceKey {
  return key in SOURCES;
}
const AGE_KEYS = ["0 - 14", "15 - 24", "25 - 44", "45 - 64", "oltre 64"] as const;
// Il percorso dello snapshot serve solo ai messaggi d'errore: il file vero lo scrive
// syncIncome() risolvendo il percorso rispetto a questo modulo.
const SNAPSHOT_PATH = "public/data/income.json";

// Una riga del CSV della distribuzione: la classe di reddito, la fascia d'età, il numero di
// contribuenti e l'ammontare del reddito complessivo in euro, nulli dove la fonte non li pubblica.
export interface IncomeCsvRow {
  readonly band: string;
  readonly age: string;
  readonly count: number | null;
  readonly amount: number | null;
}

// La colonna degli ammontari si cerca per nome: il CSV ne ha una trentina e l'ordine non è un
// contratto. È in euro: si legge così com'è, senza moltiplicare per mille come nel CSV dell'IRPEF.
export const AMOUNT_COLUMN = "Reddito complessivo - Ammontare in euro";

// I totali per fascia d'età letti dal secondo CSV, indicizzati con l'etichetta della
// fascia così come la scrive la fonte (più la riga TOTALE).
type AgeTotals = Readonly<Record<string, number | null>>;

// Come gli altri script di sincronizzazione: si scarica solo dal dominio ufficiale, in HTTPS.
const OFFICIAL_HOST = /(^|\.)finanze\.gov\.it$/i;
export function officialFinanceUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname) || url.username || url.password)
    throw new OfficialHostError(value, `URL non ufficiale del Dipartimento delle Finanze: ${url.origin}`);
  return url.href;
}

function integer(text: string): number | null {
  if (text === "" || text === "***") return null;
  if (!/^\d+(?:\.\d{3})*$/.test(text)) throw new ScriptError(`Numero non valido: ${text}`);
  return Number(text.replaceAll(".", ""));
}

// Un ammontare in euro: può essere negativo (le classi delle perdite), con il punto delle migliaia.
function signedInteger(text: string): number | null {
  if (text === "" || text === "***") return null;
  if (!/^-?\d+(?:\.\d{3})*$/.test(text)) throw new ScriptError(`Ammontare non valido: ${text}`);
  return Number(text.replaceAll(".", ""));
}

function lines(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .map(line => line.split(";").map(value => value.replace(/^"|"$/g, "").trim()));
}

// Una colonna attesa di una riga del CSV. Per il compilatore ogni cella può mancare: qui
// si dice una volta sola che senza quella colonna la lettura si ferma, come si fermava
// prima sul valore mancante.
function column(row: readonly string[], index: number, what: string): string {
  const value = row[index];
  if (value === undefined) throw new ScriptError(`Colonna mancante nel CSV dei redditi: ${what}`);
  return value;
}

export function parseIncomeCsv(text: string): IncomeCsvRow[] {
  const [header, ...rows] = lines(text);
  if (header?.[0] !== "Classi di reddito complessivo in euro" || header[1] !== "Classi di eta'" || header[2] !== "Numero contribuenti")
    throw new ScriptError("Schema CSV redditi cambiato");
  const amountIndex = header.indexOf(AMOUNT_COLUMN);
  if (amountIndex < 0) throw new ScriptError(`Schema CSV redditi cambiato: manca la colonna «${AMOUNT_COLUMN}»`);
  return rows
    .filter(row => row.length > 1)
    .map(row => ({
      band: column(row, 0, "classe di reddito"),
      age: column(row, 1, "classe di eta'"),
      count: integer(column(row, 2, "numero contribuenti")),
      amount: signedInteger(column(row, amountIndex, AMOUNT_COLUMN))
    }));
}

export function parseAgeTotals(text: string): AgeTotals {
  const rows = lines(text);
  const start = rows.findIndex(row => row[0] === "Classi di eta'" && row[2] === "Numero contribuenti - Frequenza");
  if (start < 0) throw new ScriptError("Schema CSV età cambiato");
  return Object.fromEntries(
    rows
      .slice(start + 1)
      .filter(row => row.length > 2)
      .map((row): [string, number | null] => [column(row, 0, "classe di eta'"), integer(column(row, 2, "numero contribuenti"))])
  );
}

function parseBand(label: string): IncomeBand {
  if (label === "zero") return { label, lower: 0, upper: 0 };
  if (label === "minore di -1.000") return { label, lower: null, upper: -1000 };
  if (label === "oltre 300.000") return { label, lower: 300000, upper: null };
  const match = /^da (-?[\d.]+) a (-?[\d.]+)$/.exec(label);
  if (match === null) throw new ScriptError(`Classe sconosciuta: ${label}`);
  const [, lower, upper] = match;
  if (lower === undefined || upper === undefined) throw new ScriptError(`Classe sconosciuta: ${label}`);
  return { label, lower: Number(lower.replaceAll(".", "")), upper: Number(upper.replaceAll(".", "")) };
}

// La classe di reddito a un certo indice. Dopo il controllo sulla lunghezza il posto c'è
// sempre, ma il compilatore non lo sa: se manca davvero, lo snapshot è fuori forma.
function bandAt(bands: readonly IncomeBand[], index: number): IncomeBand {
  const band = bands[index];
  if (band === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, `Classe di reddito mancante alla posizione ${index}`);
  return band;
}

// Il totale dei contribuenti di una fascia d'età (o della riga TOTALE) letto dal CSV.
function ageTotal(totals: AgeTotals, key: string): number {
  const total = totals[key];
  if (total === null || total === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, `Totale dei contribuenti mancante per ${key}`);
  return total;
}

// Gli ammontari di un gruppo: uno per classe, nulli esattamente dove è nullo il conteggio (la fonte li
// nasconde insieme), interi, e dentro i limiti della classe: n contribuenti di «da 29.000 a 35.000»
// dichiarano fra 29.000 × n e 35.000 × n euro. È il controllo che dice che la colonna è in euro: un
// ammontare in migliaia starebbe mille volte sotto il limite inferiore.
function validateAmounts(bands: readonly IncomeBand[], group: IncomeGroup): void {
  if (group.amounts.length !== bands.length) throw new SnapshotShapeError(SNAPSHOT_PATH, `Ammontari mancanti per ${group.key}`);
  group.amounts.forEach((amount, index) => {
    const count = group.counts[index];
    const band = bandAt(bands, index);
    if ((amount === null) !== (count === null))
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Ammontare e conteggio non pubblicati insieme: ${group.key}, ${band.label}`);
    if (amount === null || count === null || count === undefined) return;
    const low = band.lower === null ? -Infinity : band.lower * count;
    const high = band.upper === null ? Infinity : band.upper * count;
    if (!Number.isSafeInteger(amount) || amount < low || amount > high)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Ammontare fuori dai limiti della classe: ${group.key}, ${band.label}`);
  });
}

export function validateIncomeSnapshot(data: unknown): void {
  if (!isIncomeSnapshot(data))
    throw new SnapshotShapeError(
      SNAPSHOT_PATH,
      "Lo snapshot dei redditi non ha la forma attesa: servono taxYear, declarationYear, total, sources, bands e groups."
    );
  if (data.taxYear !== 2024 || data.declarationYear !== 2025 || data.bands.length !== 34 || data.groups.length !== 5)
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Copertura snapshot cambiata");
  if (data.groups.reduce((sum, group) => sum + group.total, 0) !== data.total) throw new SnapshotShapeError(SNAPSHOT_PATH, "Totale non riconciliato");
  if (data.groups.map(group => group.key).join("|") !== AGE_KEYS.join("|")) throw new SnapshotShapeError(SNAPSHOT_PATH, "Classi età cambiate");
  const first = bandAt(data.bands, 0);
  const zero = bandAt(data.bands, 2);
  const last = bandAt(data.bands, data.bands.length - 1);
  if (first.lower !== null || first.upper !== -1000 || zero.lower !== 0 || zero.upper !== 0 || last.lower !== 300000 || last.upper !== null)
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Classi di reddito non valide");
  for (let i = 1; i < data.bands.length; i++) {
    const band = bandAt(data.bands, i);
    const previous = bandAt(data.bands, i - 1);
    if (band.lower !== previous.upper || (band.upper !== null && (band.lower === null || band.upper < band.lower)))
      throw new SnapshotShapeError(SNAPSHOT_PATH, "Classi di reddito non ordinate o discontinue");
  }
  for (const group of data.groups) {
    if (
      !Number.isSafeInteger(group.total) ||
      group.total <= 0 ||
      group.counts.length !== data.bands.length ||
      group.counts.some(n => n !== null && (!Number.isSafeInteger(n) || n < 0))
    )
      throw new SnapshotShapeError(SNAPSHOT_PATH, "Conteggi non validi");
    const sum = group.counts.reduce<number>((n, count) => n + (count ?? 0), 0);
    if (sum > group.total || (!group.counts.includes(null) && sum !== group.total))
      throw new SnapshotShapeError(SNAPSHOT_PATH, "Totale per età non riconciliato");
    validateAmounts(data.bands, group);
  }
  // Si scorre l'oggetto delle fonti, non una lista a parte: ogni voce di SOURCES passa da
  // qui per costruzione, quindi nessun indirizzo finisce nello snapshot senza il controllo
  // dell'host ufficiale.
  for (const [key, url] of Object.entries(SOURCES)) {
    if (!isSourceKey(key)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Fonte non autorizzata: ${key}`);
    if (data.sources[key] !== url || officialFinanceUrl(url) !== url) throw new SnapshotShapeError(SNAPSHOT_PATH, `Fonte non autorizzata: ${key}`);
  }
  // E nemmeno una fonte in più: un indirizzo che non sta in SOURCES non è passato dal
  // controllo dell'host, quindi non può stare nello snapshot.
  for (const key of Object.keys(data.sources)) if (!isSourceKey(key)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Fonte non autorizzata: ${key}`);
}

// Un CSV del Dipartimento delle Finanze. I reindirizzamenti si seguono a mano e ogni indirizzo
// d'arrivo ripassa dal controllo di OFFICIAL_HOST (official-fetch.ts): con il fetch di partenza
// un redirect portava il download fuori da finanze.gov.it senza che nessuno lo vedesse. Un solo
// tentativo, come prima.
export function fetchFinanceText(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  return fetchOfficialBody(officialFinanceUrl(url), readText, { host: OFFICIAL_HOST, timeoutMs: 30_000, attempts: 1, fetchImpl });
}

// La cella di una fascia d'età e di una classe: una e una sola riga del CSV.
function cellOf(rows: readonly IncomeCsvRow[], age: string, band: string): IncomeCsvRow {
  const matching = rows.filter(row => row.age === age && row.band === band);
  const cell = matching[0];
  if (matching.length !== 1 || cell === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, "Cella mancante o duplicata");
  return cell;
}

export async function syncIncome(): Promise<void> {
  const [csv, ageCsv] = await Promise.all([fetchFinanceText(SOURCES.distribution), fetchFinanceText(SOURCES.ageTotals)]);
  const rows = parseIncomeCsv(csv);
  const totals = parseAgeTotals(ageCsv);
  const labels = [...new Set(rows.map(row => row.band))];
  if (rows.length !== 170) throw new ScriptError("Numero righe inatteso");
  const data: IncomeSnapshot = {
    taxYear: 2024,
    declarationYear: 2025,
    sourceUpdatedAt: "2026-04-23",
    fetchedAt: new Date().toISOString(),
    source: "MEF · Dipartimento delle Finanze (fonte distinta da BDAP)",
    sources: SOURCES,
    measure: "Reddito complessivo, inclusa cedolare secca; esclusi i redditi del quadro LM (regimi forfetario e di vantaggio)",
    total: ageTotal(totals, "TOTALE"),
    bands: labels.map(parseBand),
    groups: AGE_KEYS.map((key): IncomeGroup => {
      return {
        key,
        total: ageTotal(totals, key),
        counts: labels.map(label => cellOf(rows, key, label).count),
        amounts: labels.map(label => cellOf(rows, key, label).amount)
      };
    })
  };
  validateIncomeSnapshot(data);
  const output = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data/income.json");
  await mkdir(dirname(output), { recursive: true });
  await writeFile(`${output}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
  await rename(`${output}.tmp`, output);
  console.log(`Redditi: ${data.total.toLocaleString("it-IT")} contribuenti, 34 classi × 5 fasce d’età.`);
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) {
  syncIncome().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
