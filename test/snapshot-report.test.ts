import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { must } from "../src/site/errors.ts";
import { isDebtSnapshot, isPensionsSnapshot, type DebtSnapshot } from "../src/site/types.ts";
import {
  SNAPSHOT_FILES,
  changedSnapshots,
  renderChanges,
  renderSnapshotTable,
  sameValues,
  summarizeSnapshot,
  type SnapshotFile
} from "../scripts/snapshot-report.ts";

const DATA_DIR = fileURLToPath(new URL("../public/data/", import.meta.url));
const REPORT_SCRIPT = fileURLToPath(new URL("../scripts/snapshot-report.ts", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));

// Il comando com'è: un processo Node che esegue lo script dalla cartella `cwd`.
function runReportIn(cwd: string, ...args: readonly string[]): { readonly status: number | null; readonly stdout: string; readonly stderr: string } {
  const { status, stdout, stderr } = spawnSync(process.execPath, [REPORT_SCRIPT, ...args], { cwd, encoding: "utf8" });
  return { status, stdout, stderr };
}

// ...dalla radice del repository, dove si lancia di solito.
const runReport = (...args: readonly string[]): ReturnType<typeof runReportIn> => runReportIn(REPO_ROOT, ...args);

function readSnapshot(file: SnapshotFile): unknown {
  const parsed: unknown = JSON.parse(readFileSync(`${DATA_DIR}${file}`, "utf8"));
  return parsed;
}

function readDebt(): DebtSnapshot {
  const parsed = readSnapshot("debt.json");
  if (!isDebtSnapshot(parsed)) throw new SnapshotShapeError("debt.json", "debt.json non ha la forma attesa");
  return parsed;
}

void test("il rapporto conosce ogni snapshot di public/data, e solo quelli", () => {
  // atlas.json e atlas.en.json sono a mano e non li scrive nessuno script di sync.
  const onDisk = readdirSync(DATA_DIR, { encoding: "utf8" })
    .filter(file => file.endsWith(".json") && !file.startsWith("atlas"))
    .sort();
  assert.deepEqual([...SNAPSHOT_FILES].sort(), onDisk, "uno snapshot nuovo va aggiunto a SNAPSHOT_FILES in scripts/snapshot-report.ts");
});

void test("summarizeSnapshot legge data e periodo di ogni snapshot reale", () => {
  for (const file of SNAPSHOT_FILES) {
    const summary = summarizeSnapshot(file, readSnapshot(file));
    assert.equal(summary.file, file);
    assert.match(summary.period, /\d{4}/, `${file}: il periodo deve dire almeno un anno (${summary.period})`);
    if (file === "inflation.json") assert.equal(summary.acquiredAt, null, "l'inflazione è una serie curata a mano, senza data di acquisizione");
    else assert.match(summary.acquiredAt ?? "", /^\d{4}-\d{2}-\d{2}T/, `${file}: data di acquisizione ISO`);
  }
});

void test("summarizeSnapshot rifiuta uno snapshot fuori forma dicendo quale", () => {
  assert.throws(
    () => summarizeSnapshot("wealth.json", { source: {} }),
    (error: unknown) => error instanceof SnapshotShapeError && error.message.includes("wealth.json")
  );
});

void test("sameValues ignora le date di acquisizione a qualunque profondità e vede ogni altra differenza", () => {
  const before = { source: { retrievedAt: "2026-08-01T00:00:00Z", rows: [{ year: 2024, value: 1 }] }, fetchedAt: "2026-08-01T00:00:00Z", years: [2023, 2024] };
  const later = { source: { retrievedAt: "2026-09-30T00:00:00Z", rows: [{ year: 2024, value: 1 }] }, fetchedAt: "2026-09-30T00:00:00Z", years: [2023, 2024] };
  assert.ok(sameValues(before, later));
  assert.ok(!sameValues(before, { ...later, years: [2023, 2024, 2025] }), "un anno in più");
  assert.ok(!sameValues(before, { ...later, source: { ...later.source, rows: [{ year: 2024, value: 2 }] } }), "un valore diverso in fondo");
  assert.ok(!sameValues(before, { source: later.source, fetchedAt: later.fetchedAt }), "una chiave in meno");
  assert.ok(!sameValues({ a: 1 }, { a: 1, b: 2 }), "una chiave in più");
  assert.ok(!sameValues([1, 2], { 0: 1, 1: 2 }), "un elenco non è un oggetto");
  assert.ok(!sameValues(null, {}));
  assert.ok(sameValues(null, null));
});

void test("sameValues salta il giorno di ripubblicazione della fonte, non quello di un dato del catalogo", () => {
  const eurostat = (updated: string, value: number): unknown => ({ source: { datasets: [{ code: "x", updated }] }, value });
  assert.ok(sameValues(eurostat("2026-12-18", 1), eurostat("2026-12-23", 1)));
  assert.ok(!sameValues(eurostat("2026-12-18", 1), eurostat("2026-12-23", 2)));
  const catalogue = (updated: string): unknown => ({ datasets: [{ updated }] });
  assert.ok(!sameValues(catalogue("2026-12-18"), catalogue("2026-12-23")));
});

void test("changedSnapshots non segnala un file riletto uguale e riporta il periodo di prima e di dopo", () => {
  const debt = readDebt();
  const reread: DebtSnapshot = { ...debt, source: { ...debt.source, retrievedAt: "2030-01-01T00:00:00.000Z" } };
  const extended: DebtSnapshot = { ...debt, coverage: { ...debt.coverage, latestYear: debt.coverage.latestYear + 1 } };
  const pensions = readSnapshot("pensions.json");
  assert.ok(isPensionsSnapshot(pensions));

  const before = new Map<SnapshotFile, unknown>([
    ["debt.json", debt],
    ["pensions.json", pensions]
  ]);
  assert.deepEqual(
    changedSnapshots(
      before,
      new Map<SnapshotFile, unknown>([
        ["debt.json", reread],
        ["pensions.json", pensions]
      ])
    ),
    [],
    "cambia solo la data di acquisizione: nessuna novità"
  );

  const changes = changedSnapshots(
    before,
    new Map<SnapshotFile, unknown>([
      ["debt.json", extended],
      ["pensions.json", pensions]
    ])
  );
  assert.equal(changes.length, 1);
  const change = must(changes[0], "changes[0]");
  assert.equal(change.file, "debt.json");
  assert.equal(change.before?.period, `${debt.coverage.startYear}-${debt.coverage.latestYear}`);
  assert.equal(change.after.period, `${debt.coverage.startYear}-${debt.coverage.latestYear + 1}`);

  const created = changedSnapshots(new Map<SnapshotFile, unknown>(), new Map<SnapshotFile, unknown>([["debt.json", debt]]));
  assert.equal(created.length, 1, "un file che prima non c'era è una novità");
  assert.equal(created[0]?.before, null);
});

void test("renderChanges dice le novità con periodo prima → dopo, o che non ce ne sono", () => {
  assert.match(renderChanges([]), /senza novità/);
  const debt = readDebt();
  const summary = summarizeSnapshot("debt.json", debt);
  const moved = { ...summary, period: "1995-2026" };
  const table = renderChanges([{ file: "debt.json", before: summary, after: moved }]);
  assert.match(table, /`debt\.json`/);
  assert.ok(table.includes(`${summary.period} → 1995-2026`), table);
  assert.match(renderChanges([{ file: "debt.json", before: null, after: moved }]), /\| 1995-2026 \|/);
});

void test("renderSnapshotTable elenca tutti gli snapshot con la data del giorno", () => {
  const table = renderSnapshotTable(SNAPSHOT_FILES.map(file => summarizeSnapshot(file, readSnapshot(file))));
  for (const file of SNAPSHOT_FILES) assert.ok(table.includes(`\`${file}\``), file);
  assert.match(table, /\| a mano \|/, "l'inflazione dice che è a mano");
  assert.equal(table.split("\n").length, SNAPSHOT_FILES.length + 2);
});

void test("da riga di comando, --since HEAD confronta con l'ultimo commit e un riferimento sbagliato ferma il comando", () => {
  const compared = runReport("--since", "HEAD");
  assert.equal(compared.status, 0, compared.stderr);
  assert.match(compared.stdout, /^(\| Snapshot con valori nuovi|Nessuno snapshot ha valori diversi)/);

  // Un errore di git non è «il file non c'era»: altrimenti ogni snapshot risulterebbe nuovo.
  const wrongRef = runReport("--since", "refs/heads/un-ramo-che-non-esiste");
  assert.notEqual(wrongRef.status, 0, "un riferimento inesistente deve far fallire il comando");
  assert.equal(wrongRef.stdout, "");

  const missingValue = runReport("--since");
  assert.notEqual(missingValue.status, 0);
  assert.match(missingValue.stderr, /--since vuole un riferimento/);

  const table = runReport();
  assert.equal(table.status, 0, table.stderr);
  assert.equal(table.stdout.trim().split("\n").length, SNAPSHOT_FILES.length + 2);
});

void test("da riga di comando, il confronto con un commit dà lo stesso risultato da qualunque cartella del repository", () => {
  // `git ls-tree` legge il percorso a partire dalla cartella corrente, `git show ref:percorso` a
  // partire dalla radice: lanciato da scripts/ il primo non trovava niente e tutti e tredici gli
  // snapshot risultavano cambiati. Da una cartella qualunque il risultato deve essere quello della radice.
  const fromRoot = runReport("--since", "HEAD");
  assert.equal(fromRoot.status, 0, fromRoot.stderr);
  for (const folder of ["scripts", "public/data", "test"]) {
    const nested = runReportIn(join(REPO_ROOT, folder), "--since", "HEAD");
    assert.equal(nested.status, 0, nested.stderr);
    assert.equal(nested.stdout, fromRoot.stdout, `da ${folder}/ il confronto dà un risultato diverso da quello della radice`);
  }
});
