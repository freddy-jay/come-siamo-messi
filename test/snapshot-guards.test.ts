// Le guardie is*Snapshot() sono l'unico controllo che il sito fa sul file che scarica: se
// passano, la pagina dereferenzia i campi senza chiedere altro. Qui si verifica che siano
// vere sul file davvero pubblicato e false su tre forme sbagliate che prima passavano:
// un array al posto dell'oggetto (typeof [] vale "object"), un oggetto annidato sostituito
// da un array, e una chiave annidata che manca. Senza questi casi SnapshotError
// ("Struttura inattesa") non sarebbe mai raggiungibile.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  isAnalysesSnapshot,
  isAtlasSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuropeWireSnapshot,
  isHouseholdsSnapshot,
  isInequalitySnapshot,
  isIncomeSnapshot,
  isInflationSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isStateSpendingRegionsSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "../src/site/types.ts";
import { SnapshotShapeError } from "../scripts/errors.ts";

type SnapshotRecord = Readonly<Record<string, unknown>>;

// La copia locale della guardia elementare: un oggetto, non un array.
function isRecord(value: unknown): value is SnapshotRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Un caso di prova per snapshot: il file, la sua guardia, le chiavi che devono essere
// oggetti e i percorsi che, se spariscono, devono far fallire la guardia.
interface GuardCase {
  readonly file: string;
  readonly guard: (value: unknown) => boolean;
  readonly recordKeys: readonly string[];
  readonly missingPaths: readonly (readonly string[])[];
}

const GUARD_CASES = [
  {
    file: "inflation.json",
    guard: isInflationSnapshot,
    recordKeys: ["source", "index"],
    missingPaths: [["source", "url"], ["latestYear"]]
  },
  {
    file: "state-account.json",
    guard: isStateAccountSnapshot,
    recordKeys: ["source", "coverage"],
    missingPaths: [
      ["source", "organization"],
      ["coverage", "latestActualYear"]
    ]
  },
  {
    file: "catalog.json",
    guard: isCatalogSnapshot,
    recordKeys: ["source", "quality", "stats"],
    missingPaths: [
      ["source", "license"],
      ["quality", "unindexedIdentifiers"],
      ["stats", "totalFamilies"]
    ]
  },
  { file: "atlas.json", guard: isAtlasSnapshot, recordKeys: [], missingPaths: [["method"]] },
  { file: "atlas.en.json", guard: isAtlasSnapshot, recordKeys: [], missingPaths: [["title"]] },
  {
    file: "analyses.json",
    guard: isAnalysesSnapshot,
    recordKeys: ["source", "monthly", "territories", "health", "employment", "europeanFunds"],
    missingPaths: [
      ["source", "retrievedAt"],
      ["monthly", "missing"],
      ["territories", "municipalities"],
      ["health", "pharma"],
      ["employment", "contracts"],
      ["europeanFunds", "years"]
    ]
  },
  {
    file: "debt.json",
    guard: isDebtSnapshot,
    recordKeys: ["source", "coverage"],
    missingPaths: [
      ["source", "datasets"],
      ["coverage", "compositionStartYear"],
      ["monthly", "date"],
      ["monthly", "source"]
    ]
  },
  {
    file: "pensions.json",
    guard: isPensionsSnapshot,
    recordKeys: ["source", "coverage"],
    missingPaths: [["source", "note"], ["coverage", "latestYear"], ["gdpShare"], ["countries"], ["workersAndPensioners"]]
  },
  {
    file: "households.json",
    guard: isHouseholdsSnapshot,
    recordKeys: ["source", "coverage"],
    missingPaths: [
      ["source", "url"],
      ["coverage", "latestYear"]
    ]
  },
  {
    file: "inequality.json",
    guard: isInequalitySnapshot,
    recordKeys: ["source", "coverage", "ratio", "shares", "poverty", "threshold"],
    missingPaths: [
      ["source", "retrievedAt"],
      ["coverage", "latestYear"],
      ["ratio", "countries"],
      ["shares", "QU5"],
      ["meanIncome"],
      ["poverty", "eu27"],
      ["threshold", "A1"]
    ]
  },
  {
    file: "wealth.json",
    guard: isWealthSnapshot,
    recordKeys: ["source", "coverage"],
    missingPaths: [
      ["source", "fileUrl"],
      ["coverage", "note"]
    ]
  },
  {
    file: "income.json",
    guard: isIncomeSnapshot,
    recordKeys: ["sources"],
    missingPaths: [["measure"], ["fetchedAt"]]
  },
  {
    file: "come-va.json",
    guard: isComeVaSnapshot,
    recordKeys: ["source", "labour", "gdp", "taxes"],
    missingPaths: [
      ["source", "datasets"],
      ["labour", "quarters"],
      ["gdp", "series"],
      ["taxes", "years"]
    ]
  },
  {
    file: "europe.json",
    guard: isEuropeWireSnapshot,
    recordKeys: ["source", "geographies", "series"],
    missingPaths: [["source", "label"]]
  },
  {
    file: "state-spending-regions.json",
    guard: isStateSpendingRegionsSnapshot,
    recordKeys: ["source", "measures"],
    missingPaths: [
      ["source", "catalogUrl"],
      ["measures", "gdpShare"]
    ]
  },
  {
    file: "territorial-accounts.json",
    guard: isTerritorialAccountsSnapshot,
    recordKeys: ["source"],
    missingPaths: [
      ["source", "license"],
      ["source", "methodUrl"]
    ]
  }
] as const satisfies readonly GuardCase[];

async function readSnapshot(file: string): Promise<SnapshotRecord> {
  const path = new URL(`../public/data/${file}`, import.meta.url);
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isRecord(parsed)) throw new SnapshotShapeError(path.pathname, `${file} non è un oggetto`);
  return parsed;
}

// Toglie la chiave in fondo al percorso ricostruendo gli oggetti attraversati: niente
// delete e niente mutazione dello snapshot letto, che serve intero agli altri casi.
function withoutPath(record: SnapshotRecord, path: readonly string[]): SnapshotRecord {
  const [head, ...rest] = path;
  if (head === undefined) return record;
  const entries = Object.entries(record);
  if (rest.length === 0) return Object.fromEntries(entries.filter(([key]) => key !== head));
  return Object.fromEntries(
    entries.map(([key, value]): readonly [string, unknown] => (key === head && isRecord(value) ? [key, withoutPath(value, rest)] : [key, value]))
  );
}

// Mette un array vuoto al posto di un oggetto: è la forma che passava prima, perché
// typeof [] vale "object" e la guardia non guardava Array.isArray.
function withArrayAt(record: SnapshotRecord, key: string): SnapshotRecord {
  return Object.fromEntries(Object.entries(record).map(([name, value]): readonly [string, unknown] => (name === key ? [name, []] : [name, value])));
}

for (const testCase of GUARD_CASES) {
  void test(`la guardia di ${testCase.file} riconosce lo snapshot pubblicato e rifiuta le forme sbagliate`, async () => {
    const snapshot = await readSnapshot(testCase.file);
    assert.ok(testCase.guard(snapshot), `la guardia deve accettare il file pubblicato ${testCase.file}`);

    assert.equal(testCase.guard([]), false, `un array non è uno snapshot: ${testCase.file}`);
    assert.equal(testCase.guard(null), false, `null non è uno snapshot: ${testCase.file}`);
    assert.equal(testCase.guard("snapshot"), false, `una stringa non è uno snapshot: ${testCase.file}`);

    for (const key of testCase.recordKeys) {
      assert.equal(testCase.guard(withArrayAt(snapshot, key)), false, `${testCase.file}: un array al posto di ${key} deve essere rifiutato`);
      assert.equal(testCase.guard(withoutPath(snapshot, [key])), false, `${testCase.file}: senza ${key} lo snapshot deve essere rifiutato`);
    }

    for (const path of testCase.missingPaths) {
      assert.equal(testCase.guard(withoutPath(snapshot, path)), false, `${testCase.file}: senza ${path.join(".")} lo snapshot deve essere rifiutato`);
    }
  });
}
