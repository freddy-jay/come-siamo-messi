// Costruisce public/data/irpef.json dalle statistiche sulle dichiarazioni dei redditi del MEF,
// Dipartimento delle Finanze: il CSV ufficiale «Calcolo dell'IRPEF» per classi di reddito complessivo
// (dichiarazioni 2025, anno d'imposta 2024). È la fonte di /le-mie-tasse: contribuenti, reddito
// complessivo, reddito complessivo al netto della cedolare secca e imposta netta per ognuna delle 34
// classi, più la riga ufficiale TOTALE. Lo snapshot si costruisce in memoria, si valida e si scrive
// in modo atomico (file temporaneo poi rinominato), come gli altri script di sincronizzazione.
//
// Gli ammontari di questo CSV sono in MIGLIAIA di euro (la riga «Ammontare in migliaia di euro»
// sotto la tabella), a differenza del CSV dei redditi per età letto da sync-income.ts, che è in euro.
// La validazione lo controlla due volte: la riga dell'unità deve esserci, e il reddito complessivo di
// ogni classe moltiplicato per mille deve stare fra i limiti della classe per il numero dei suoi
// contribuenti; un ammontare in euro starebbe mille volte sopra il limite superiore.
import { mkdir, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isIrpefSnapshot, type IrpefClass, type IrpefFigures, type IrpefSnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { fetchFinanceText, officialFinanceUrl } from "./sync-income.ts";

export const SOURCES = {
  classes: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?export=3&media=no&page=3&personalizza=no&tree=2025AAPFTOT020602",
  table: "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?export=0&media=no&page=3&personalizza=no&tree=2025AAPFTOT020602",
  methodology: "https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/analisi_dati_2024_irpef.pdf"
} as const;
type SourceKey = keyof typeof SOURCES;
function isSourceKey(key: string): key is SourceKey {
  return key in SOURCES;
}

const SNAPSHOT_PATH = "public/data/irpef.json";
const CLASS_COUNT = 34;
export const UNIT_LINE = "Ammontare in migliaia di euro";

// Le colonne lette, per nome: il CSV ne ha una trentina e l'ordine non è un contratto.
export const COLUMNS = {
  taxpayers: "Numero contribuenti",
  incomeCount: "Reddito complessivo - Frequenza",
  income: "Reddito complessivo - Ammontare",
  incomeNetOfFlatTaxCount: "Reddito complessivo al netto della cedolare secca - Frequenza",
  incomeNetOfFlatTax: "Reddito complessivo al netto della cedolare secca - Ammontare",
  netTaxCount: "Imposta netta - Frequenza",
  netTax: "Imposta netta - Ammontare"
} as const satisfies Readonly<Record<keyof IrpefFigures, string>>;

const FIGURE_KEYS = [
  "taxpayers",
  "incomeCount",
  "income",
  "incomeNetOfFlatTaxCount",
  "incomeNetOfFlatTax",
  "netTaxCount",
  "netTax"
] as const satisfies readonly (keyof IrpefFigures)[];

// Una riga del CSV letta: l'etichetta della classe (o «TOTALE») e le sei cifre.
export interface IrpefCsvRow extends IrpefFigures {
  readonly label: string;
}

export interface IrpefCsv {
  readonly declarationYear: number;
  readonly taxYear: number;
  readonly updatedAt: string;
  readonly rows: readonly IrpefCsvRow[];
}

function lines(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .map(line => line.split(";").map(value => value.replace(/^"|"$/g, "").trim()));
}

// Un numero del CSV, con il punto delle migliaia e il segno davanti alle classi delle perdite. «***» è
// una cella che il MEF non pubblica: le colonne che legge la pagina devono esserci tutte, e una cella
// nascosta ferma la lettura invece di diventare uno zero.
function figure(text: string | undefined, what: string): number {
  if (text === undefined || text === "" || text === "***") throw new SnapshotShapeError(SNAPSHOT_PATH, `Cella non pubblicata: ${what}`);
  if (!/^-?\d{1,3}(?:\.\d{3})*$/.test(text)) throw new ScriptError(`Numero non valido nel CSV dell'IRPEF (${what}): ${text}`);
  return Number(text.replaceAll(".", ""));
}

const MONTHS: Readonly<Record<string, string>> = {
  gennaio: "01",
  febbraio: "02",
  marzo: "03",
  aprile: "04",
  maggio: "05",
  giugno: "06",
  luglio: "07",
  agosto: "08",
  settembre: "09",
  ottobre: "10",
  novembre: "11",
  dicembre: "12"
};

// «23 Aprile 2026» → «2026-04-23».
function isoDate(text: string): string {
  const match = /^(\d{1,2}) (\p{L}+) (\d{4})$/u.exec(text);
  const month = match?.[2] === undefined ? undefined : MONTHS[match[2].toLowerCase()];
  if (match === null || month === undefined) throw new ScriptError(`Data di aggiornamento non valida nel CSV dell'IRPEF: ${text}`);
  return `${match[3] ?? ""}-${month}-${(match[1] ?? "").padStart(2, "0")}`;
}

export function parseIrpefCsv(text: string): IrpefCsv {
  const rows = lines(text);
  const title = rows[0]?.[0] ?? "";
  const years = /Dichiarazioni (\d{4}) - Anno d'imposta (\d{4})/.exec(title);
  if (years === null) throw new ScriptError(`Intestazione del CSV dell'IRPEF cambiata: ${title}`);
  const meta = (key: string): string => {
    const value = rows.find(row => row[0] === key)?.[1];
    if (value === undefined || value === "") throw new ScriptError(`Manca «${key}» nel CSV dell'IRPEF`);
    return value;
  };
  if (
    meta("Tipo di imposta:") !== "IRPEF" ||
    meta("Tematica:") !== "Calcolo dell'IRPEF" ||
    meta("Classificazione:") !== "Classi di reddito complessivo in euro"
  )
    throw new ScriptError("Il CSV dell'IRPEF non è più la tabella per classi di reddito complessivo");
  if (!rows.some(row => row[0] === UNIT_LINE)) throw new ScriptError(`Il CSV dell'IRPEF non dice più «${UNIT_LINE}»: unità degli ammontari da ricontrollare`);
  const headerIndex = rows.findIndex(row => row[0] === "Classi di reddito complessivo in euro");
  const header = rows[headerIndex];
  if (header === undefined) throw new ScriptError("Schema del CSV dell'IRPEF cambiato: manca l'intestazione delle colonne");
  const indexOf = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new ScriptError(`Schema del CSV dell'IRPEF cambiato: manca la colonna «${name}»`);
    return index;
  };
  const indices = Object.fromEntries(FIGURE_KEYS.map(key => [key, indexOf(COLUMNS[key])]));
  const at = (row: readonly string[], key: keyof IrpefFigures): number => figure(row[indices[key] ?? -1], `${row[0] ?? "?"}, ${COLUMNS[key]}`);
  const body = rows.slice(headerIndex + 1);
  const end = body.findIndex(row => row.length < 3);
  return {
    declarationYear: Number(years[1]),
    taxYear: Number(years[2]),
    updatedAt: isoDate(meta("Data ultimo aggiornamento:")),
    rows: (end < 0 ? body : body.slice(0, end)).map(row => ({
      label: row[0] ?? "",
      taxpayers: at(row, "taxpayers"),
      incomeCount: at(row, "incomeCount"),
      income: at(row, "income"),
      incomeNetOfFlatTaxCount: at(row, "incomeNetOfFlatTaxCount"),
      incomeNetOfFlatTax: at(row, "incomeNetOfFlatTax"),
      netTaxCount: at(row, "netTaxCount"),
      netTax: at(row, "netTax")
    }))
  };
}

// I limiti di una classe dal nome ufficiale, come in sync-income.ts: «zero» è solo lo zero, la prima
// classe non ha un limite sotto, l'ultima non ne ha uno sopra.
export function classBounds(label: string): Pick<IrpefClass, "lower" | "upper"> {
  if (label === "zero") return { lower: 0, upper: 0 };
  const below = /^minore di (-?[\d.]+)$/.exec(label);
  if (below?.[1] !== undefined) return { lower: null, upper: Number(below[1].replaceAll(".", "")) };
  const above = /^oltre (-?[\d.]+)$/.exec(label);
  if (above?.[1] !== undefined) return { lower: Number(above[1].replaceAll(".", "")), upper: null };
  const match = /^da (-?[\d.]+) a (-?[\d.]+)$/.exec(label);
  if (match?.[1] === undefined || match[2] === undefined) throw new ScriptError(`Classe sconosciuta nel CSV dell'IRPEF: ${label}`);
  return { lower: Number(match[1].replaceAll(".", "")), upper: Number(match[2].replaceAll(".", "")) };
}

function classAt(classes: readonly IrpefClass[], index: number): IrpefClass {
  const item = classes[index];
  if (item === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, `Classe mancante alla posizione ${index}`);
  return item;
}

// L'arrotondamento alle migliaia: ogni classe può spostare la somma di mezzo migliaio, quindi la somma
// delle classi sta entro un migliaio per classe dal totale ufficiale. Non si corregge nessuna classe.
function roundingTolerance(classes: readonly IrpefClass[]): number {
  return classes.length;
}

export function validateIrpefSnapshot(data: unknown): void {
  if (!isIrpefSnapshot(data))
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Lo snapshot dell'IRPEF non ha la forma attesa: servono anni, fonti, unità, classi e totale.");
  if (data.declarationYear !== data.taxYear + 1 || data.classes.length !== CLASS_COUNT)
    throw new SnapshotShapeError(SNAPSHOT_PATH, `Copertura cambiata: ${data.classes.length} classi, dichiarazioni ${data.declarationYear}`);
  const first = classAt(data.classes, 0);
  const zero = classAt(data.classes, 2);
  const last = classAt(data.classes, data.classes.length - 1);
  if (first.lower !== null || first.upper !== -1000 || zero.lower !== 0 || zero.upper !== 0 || last.lower !== 300000 || last.upper !== null)
    throw new SnapshotShapeError(SNAPSHOT_PATH, "Classi di reddito non valide");
  data.classes.forEach((item, index) => {
    if (index > 0 && item.lower !== classAt(data.classes, index - 1).upper)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Classi di reddito non ordinate o discontinue: ${item.label}`);
    for (const key of FIGURE_KEYS) if (!Number.isSafeInteger(item[key])) throw new SnapshotShapeError(SNAPSHOT_PATH, `Cifra non intera: ${item.label}, ${key}`);
    if ([item.incomeCount, item.incomeNetOfFlatTaxCount, item.netTaxCount].some(count => count < 0 || count > item.taxpayers) || item.taxpayers <= 0)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Contribuenti non validi: ${item.label}`);
    if (item.netTax < 0 || (item.netTaxCount === 0 && item.netTax !== 0))
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Imposta netta non valida: ${item.label}`);
    // Il reddito complessivo della classe (in migliaia) fra i limiti della classe per i contribuenti che
    // lo dichiarano, con mezzo migliaio di arrotondamento: è il controllo che dice che l'unità è la
    // migliaia di euro.
    const low = item.lower === null ? -Infinity : (item.lower * item.incomeCount) / 1000 - 0.5;
    const high = item.upper === null ? Infinity : (item.upper * item.incomeCount) / 1000 + 0.5;
    if (item.income < low || item.income > high)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Reddito complessivo fuori dai limiti della classe (unità in migliaia?): ${item.label}`);
    // Il reddito al netto della cedolare secca ne toglie una parte: non supera il reddito complessivo.
    if (item.incomeNetOfFlatTax > item.income)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Reddito al netto della cedolare secca oltre il totale: ${item.label}`);
  });
  // La riga TOTALE è quella ufficiale: i contribuenti tornano esatti, gli ammontari entro l'arrotondamento.
  for (const key of FIGURE_KEYS) {
    const sum = data.classes.reduce((total, item) => total + item[key], 0);
    const exact = key === "taxpayers" || key === "incomeCount" || key === "incomeNetOfFlatTaxCount" || key === "netTaxCount";
    if (exact ? sum !== data.total[key] : Math.abs(sum - data.total[key]) > roundingTolerance(data.classes))
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Totale ufficiale non riconciliato con le classi: ${key} (${sum} contro ${data.total[key]})`);
  }
  if (data.total.incomeNetOfFlatTax <= 0 || data.total.netTax <= 0) throw new SnapshotShapeError(SNAPSHOT_PATH, "Totali ufficiali non positivi");
  // Ogni fonte di SOURCES, e nessun'altra, passa dal controllo dell'host ufficiale.
  for (const [key, url] of Object.entries(SOURCES))
    if (!isSourceKey(key) || data.sources[key] !== url || officialFinanceUrl(url) !== url)
      throw new SnapshotShapeError(SNAPSHOT_PATH, `Fonte non autorizzata: ${key}`);
  // E nessuna in più: un indirizzo che non sta in SOURCES non è passato dal controllo dell'host.
  for (const key of Object.keys(data.sources)) if (!isSourceKey(key)) throw new SnapshotShapeError(SNAPSHOT_PATH, `Fonte non autorizzata: ${key}`);
}

// Lo snapshot dal testo del CSV: le 34 classi con i loro limiti e la riga TOTALE, che deve esserci.
export function buildIrpefSnapshot(csv: IrpefCsv, fetchedAt: string): IrpefSnapshot {
  const totalRows = csv.rows.filter(row => row.label === "TOTALE");
  const totalRow = totalRows[0];
  if (totalRows.length !== 1 || totalRow === undefined) throw new SnapshotShapeError(SNAPSHOT_PATH, "Manca la riga ufficiale TOTALE (o è ripetuta)");
  const total: IrpefFigures = {
    taxpayers: totalRow.taxpayers,
    incomeCount: totalRow.incomeCount,
    income: totalRow.income,
    incomeNetOfFlatTaxCount: totalRow.incomeNetOfFlatTaxCount,
    incomeNetOfFlatTax: totalRow.incomeNetOfFlatTax,
    netTaxCount: totalRow.netTaxCount,
    netTax: totalRow.netTax
  };
  return {
    taxYear: csv.taxYear,
    declarationYear: csv.declarationYear,
    sourceUpdatedAt: csv.updatedAt,
    fetchedAt,
    source: "MEF · Dipartimento delle Finanze (fonte distinta da BDAP)",
    sources: SOURCES,
    amountUnit: "migliaia di euro",
    measure:
      "Classi di reddito complessivo, inclusa cedolare secca; rapporto calcolato sul reddito complessivo al netto della cedolare secca; esclusi i redditi del quadro LM (regimi forfetario e di vantaggio). Imposta netta dichiarata, non riscossa.",
    classes: csv.rows.filter(row => row.label !== "TOTALE").map(row => ({ ...row, ...classBounds(row.label) })),
    total
  };
}

export async function syncIrpef(fetchImpl: typeof fetch = fetch): Promise<void> {
  const csv = parseIrpefCsv(await fetchFinanceText(SOURCES.classes, fetchImpl));
  const data = buildIrpefSnapshot(csv, new Date().toISOString());
  validateIrpefSnapshot(data);
  const output = resolve(dirname(fileURLToPath(import.meta.url)), `../${SNAPSHOT_PATH}`);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(`${output}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
  await rename(`${output}.tmp`, output);
  console.log(`IRPEF: ${String(data.classes.length)} classi, ${String(data.total.taxpayers)} contribuenti, anno d’imposta ${String(data.taxYear)}.`);
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) {
  syncIrpef().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
