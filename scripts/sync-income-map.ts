// Reddito e stipendio medio dichiarati in ogni comune, per le viste in euro di /mappa-italia.
//
// Due fonti: le dichiarazioni dei redditi su base comunale del MEF, Dipartimento delle Finanze (quanti
// dichiarano e quanto, per tipo di reddito), e i confini dei comuni di ISTAT, versione generalizzata, che
// dicono a quale comune appartiene ogni quadrato di population-grid.json. Le medie sono divisioni del
// portale: ammontare diviso frequenza. Ogni comune del MEF deve avere un confine e ogni confine un reddito.
//
//   node scripts/sync-income-map.ts

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decodeGrid } from "../src/site/population-relief.ts";
import { type IncomeMapComune, type IncomeMapSnapshot, isIncomeMapSnapshot, isPopulationGridSnapshot, type PopulationGridSnapshot } from "../src/site/types.ts";
import { assignSquares, readDbf, readPolygons, type Ring } from "./comune-borders.ts";
import { SnapshotShapeError } from "./errors.ts";
import { fetchOfficialBody, readBuffer } from "./official-fetch.ts";
import { inflateEntry, locateEntry } from "./sync-population-grid.ts";

export const INCOME_HOST = /^www1\.finanze\.gov\.it$/i;
export const BORDERS_HOST = /^www\.istat\.it$/i;
// L'anno d'imposta e i confini in vigore il 1° gennaio dopo, quando si dichiara.
const TAX_YEAR = 2024;
const BORDERS_YEAR = TAX_YEAR + 1;
const FILE = `Redditi_e_principali_variabili_IRPEF_su_base_comunale_CSV_${String(TAX_YEAR)}`;
export const INCOME_URL = `https://www1.finanze.gov.it/finanze/analisi_stat/public/v_4_0_0/contenuti/${FILE}.zip?d=1615465800`;
// I confini generalizzati di un anno: li chiede anche scripts/sync-comuni.ts, per l'anno dei suoi pagamenti.
export const bordersUrl = (year: number): string =>
  `https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/${String(year)}/Limiti0101${String(year)}_g.zip`;
export const BORDERS_URL = bordersUrl(BORDERS_YEAR);
const CATALOG_URL = "https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?opendata=yes";

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), "../public/data");
const DEFAULT_OUTPUT = resolve(DATA, "income-map.json");

export function readEntry(archive: Buffer, name: string): Buffer {
  const { offset, size } = locateEntry(archive, name);
  return inflateEntry(archive.subarray(offset), size);
}

// --- Le dichiarazioni ----------------------------------------------------------------------------------

export interface Declared {
  readonly taxpayers: number;
  readonly incomeTotal: number;
  readonly employees: number;
  readonly salaryTotal: number;
}

export interface ComuneDeclared extends Declared {
  readonly code: string;
  readonly province: string;
}

const COLUMNS = {
  year: "Anno di imposta",
  code: "Codice Istat Comune",
  province: "Sigla Provincia",
  taxpayers: "Reddito complessivo - Frequenza",
  incomeTotal: "Reddito complessivo - Ammontare in euro",
  employees: "Reddito da lavoro dipendente e assimilati - Frequenza",
  salaryTotal: "Reddito da lavoro dipendente e assimilati - Ammontare in euro"
} as const;

export function parseDeclarations(csv: string): readonly ComuneDeclared[] {
  const [header = "", ...lines] = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const names = header.split(";").map(name => name.trim());
  const at = (name: string): number => {
    const index = names.indexOf(name);
    if (index === -1) throw new SnapshotShapeError(INCOME_URL, `manca la colonna «${name}»`);
    return index;
  };
  const columns = {
    year: at(COLUMNS.year),
    code: at(COLUMNS.code),
    province: at(COLUMNS.province),
    taxpayers: at(COLUMNS.taxpayers),
    incomeTotal: at(COLUMNS.incomeTotal),
    employees: at(COLUMNS.employees),
    salaryTotal: at(COLUMNS.salaryTotal)
  };
  return lines
    .filter(line => line.trim() !== "")
    .map(line => {
      const cells = line.split(";").map(cell => cell.trim());
      const code = cells[columns.code] ?? "";
      if (cells[columns.year] !== String(TAX_YEAR)) throw new SnapshotShapeError(INCOME_URL, `anno d'imposta inatteso in ${code}`);
      // Una cella vuota è un dato oscurato perché riguarda poche persone: senza, la media non esiste.
      const amount = (index: number, low: number): number => {
        const text = cells[index] ?? "";
        const value = Number(text);
        if (text === "" || !Number.isInteger(value) || value < low)
          throw new SnapshotShapeError(INCOME_URL, `cella «${names[index] ?? "?"}» non leggibile nel comune ${code}`);
        return value;
      };
      return {
        code,
        province: cells[columns.province] ?? "",
        taxpayers: amount(columns.taxpayers, 1),
        incomeTotal: amount(columns.incomeTotal, -Infinity),
        employees: amount(columns.employees, 1),
        salaryTotal: amount(columns.salaryTotal, 0)
      };
    });
}

// --- Lo snapshot ---------------------------------------------------------------------------------------

export interface ComuneBorder {
  readonly code: string;
  readonly name: string;
  readonly rings: readonly Ring[];
}

export function readBorders(archive: Buffer, year = BORDERS_YEAR): readonly ComuneBorder[] {
  const layer = `Com0101${String(year)}_g`;
  const rows = readDbf(readEntry(archive, `${layer}/${layer}_WGS84.dbf`));
  const shapes = readPolygons(readEntry(archive, `${layer}/${layer}_WGS84.shp`));
  if (rows.length !== shapes.length) throw new SnapshotShapeError(bordersUrl(year), "la tabella e i confini non hanno le stesse righe");
  return rows.map((row, index) => ({ code: row["PRO_COM_T"] ?? "", name: row["COMUNE"] ?? "", rings: shapes[index] ?? [] }));
}

export function buildIncomeMap(
  declared: readonly ComuneDeclared[],
  borders: readonly ComuneBorder[],
  population: PopulationGridSnapshot,
  retrievedAt = new Date().toISOString()
): IncomeMapSnapshot {
  // I contribuenti senza un comune («Mancante/errata») contano solo nella media nazionale.
  const byCode = new Map(declared.filter(row => row.code !== "0").map(row => [row.code, row]));
  const known = new Set(borders.map(border => border.code));
  const lost = [...byCode.keys()].filter(code => !known.has(code));
  if (lost.length > 0) throw new SnapshotShapeError(INCOME_URL, `comuni senza confine ISTAT: ${lost.slice(0, 5).join(", ")}`);
  const comuni = borders.map((border): IncomeMapComune => {
    const row = byCode.get(border.code);
    if (row === undefined) throw new SnapshotShapeError(BORDERS_URL, `comune senza dichiarazioni: ${border.name} (${border.code})`);
    return [border.name, row.province, row.taxpayers, Math.round(row.incomeTotal / row.taxpayers), row.employees, Math.round(row.salaryTotal / row.employees)];
  });
  const grid = decodeGrid(population);
  const owners = assignSquares(
    grid,
    borders.map(border => border.rings)
  );
  const rows = Array.from({ length: grid.height }, (_unused, line) => {
    const runs: number[] = [];
    for (let column = 0; column < grid.width; column += 1) {
      const index = line * grid.width + column;
      if ((grid.cells[index] ?? -1) < 0) continue;
      const owner = owners[index] ?? -1;
      if (runs.at(-2) === owner) runs.push((runs.pop() ?? 0) + 1);
      else runs.push(owner, 1);
    }
    return runs;
  });
  const sum = (read: (row: Declared) => number): number => declared.reduce((total, row) => total + read(row), 0);
  const taxpayers = sum(row => row.taxpayers);
  const employees = sum(row => row.employees);
  const seen = new Set(owners);
  const snapshot: IncomeMapSnapshot = {
    source: {
      label: `MEF, Dipartimento delle Finanze · Redditi e principali variabili IRPEF su base comunale, anno d'imposta ${String(TAX_YEAR)}`,
      url: INCOME_URL,
      catalog: CATALOG_URL,
      bordersLabel: `ISTAT · Confini dei comuni al 1° gennaio ${String(TAX_YEAR + 1)}, versione generalizzata`,
      bordersUrl: BORDERS_URL,
      retrievedAt
    },
    taxYear: TAX_YEAR,
    origin: population.origin,
    width: population.width,
    height: population.height,
    comuni,
    rows,
    italy: {
      taxpayers,
      income: Math.round(sum(row => row.incomeTotal) / taxpayers),
      employees,
      salary: Math.round(sum(row => row.salaryTotal) / employees)
    },
    hidden: comuni.filter((_comune, index) => !seen.has(index)).length
  };
  if (!isIncomeMapSnapshot(snapshot)) throw new SnapshotShapeError(DEFAULT_OUTPUT, "mappa dei redditi fuori forma");
  return snapshot;
}

export interface SyncIncomeMapOptions {
  readonly output?: string;
  readonly fetchImpl?: typeof fetch;
}

export async function syncIncomeMap({ output = DEFAULT_OUTPUT, fetchImpl = fetch }: SyncIncomeMapOptions = {}): Promise<IncomeMapSnapshot> {
  const path = resolve(DATA, "population-grid.json");
  const population: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isPopulationGridSnapshot(population)) throw new SnapshotShapeError(path, "manca la griglia: prima npm run sync:population-grid");
  const [income, borders] = await Promise.all([
    fetchOfficialBody(INCOME_URL, readBuffer, { host: INCOME_HOST, timeoutMs: 120_000, fetchImpl }),
    fetchOfficialBody(BORDERS_URL, readBuffer, { host: BORDERS_HOST, timeoutMs: 120_000, fetchImpl })
  ]);
  const snapshot = buildIncomeMap(parseDeclarations(readEntry(income, `${FILE}.csv`).toString("latin1")), readBorders(borders), population);
  if (snapshot.comuni.length < 7_000) throw new SnapshotShapeError(output, "troppo pochi comuni: file incompleto?");
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot)}\n`);
  await rename(temporary, output);
  console.log(`Redditi scritti in ${output}: ${String(snapshot.comuni.length)} comuni, ${String(snapshot.hidden)} troppo piccoli per la mappa.`);
  return snapshot;
}

const entryPath = process.argv[1];
if (entryPath !== undefined && entryPath !== "" && import.meta.url === pathToFileURL(resolve(entryPath)).href) {
  syncIncomeMap().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
