import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SnapshotShapeError } from "../scripts/errors.ts";
import { isRecord } from "../scripts/guards.ts";

const PACKAGE_PATH = fileURLToPath(new URL("../package.json", import.meta.url));
const SCRIPTS_DIR = fileURLToPath(new URL("../scripts/", import.meta.url));

// I comandi di package.json come mappa nome -> comando. Un valore che non è testo non è un
// comando: ci si ferma invece di ignorarlo.
function packageScripts(): ReadonlyMap<string, string> {
  const parsed: unknown = JSON.parse(readFileSync(PACKAGE_PATH, "utf8"));
  const scripts = isRecord(parsed) ? parsed["scripts"] : undefined;
  if (!isRecord(scripts)) throw new SnapshotShapeError(PACKAGE_PATH, "package.json non ha la sezione scripts");
  const commands = new Map<string, string>();
  for (const [name, command] of Object.entries(scripts)) {
    if (typeof command !== "string") throw new SnapshotShapeError(PACKAGE_PATH, `Lo script npm ${name} non è un comando`);
    commands.set(name, command);
  }
  return commands;
}

// Gli script `sync-*.ts` che un comando npm esegue, nell'ordine in cui partono: direttamente
// (`node scripts/sync-x.ts`) o passando da un altro comando npm (`npm run sync:regions`).
function syncScriptsRunBy(name: string, commands: ReadonlyMap<string, string>, visited = new Set<string>()): string[] {
  if (visited.has(name)) return [];
  visited.add(name);
  const command = commands.get(name);
  if (command === undefined) throw new SnapshotShapeError(PACKAGE_PATH, `Lo script npm ${name} non esiste`);
  return command.split("&&").flatMap(part => {
    const step = part.trim();
    const npmName = /^npm run ([\w:-]+)$/.exec(step)?.[1];
    if (npmName !== undefined) return syncScriptsRunBy(npmName, commands, visited);
    const scriptFile = /^node scripts\/(sync-[\w-]+\.ts)$/.exec(step)?.[1];
    return scriptFile === undefined ? [] : [scriptFile];
  });
}

void test("syncScriptsRunBy segue anche i comandi npm richiamati dalla catena", () => {
  const commands = new Map([
    ["sync", "node scripts/sync-a.ts && npm run sync:b && node scripts/sync-d.ts"],
    ["sync:b", "node scripts/sync-b.ts && node scripts/sync-c.ts"],
    ["build", "node scripts/build-site.ts"]
  ]);
  assert.deepEqual(syncScriptsRunBy("sync", commands), ["sync-a.ts", "sync-b.ts", "sync-c.ts", "sync-d.ts"]);
  assert.deepEqual(syncScriptsRunBy("build", commands), []);
});

void test("npm run sync raggiunge ogni scripts/sync-*.ts, e il catalogo parte per primo", () => {
  const onDisk = readdirSync(SCRIPTS_DIR, { encoding: "utf8" })
    .filter(file => /^sync-[\w-]+\.ts$/.test(file))
    .sort();
  const chain = syncScriptsRunBy("sync", packageScripts());
  assert.deepEqual(
    [...chain].sort(),
    onDisk,
    "uno script di sincronizzazione esiste ma npm run sync non lo esegue (o richiama uno script che non esiste): agganciarlo in package.json"
  );
  assert.equal(new Set(chain).size, chain.length, "uno script compare due volte nella catena");
  assert.equal(chain[0], "sync-catalog.ts", "gli altri script BDAP leggono catalog.json: il catalogo va rifatto per primo");
});

void test("sync:regions esegue i due snapshot della pagina Regioni e npm run sync lo richiama", () => {
  const commands = packageScripts();
  assert.deepEqual(syncScriptsRunBy("sync:regions", commands), ["sync-territorial-accounts.ts", "sync-state-spending-regions.ts"]);
  assert.ok(commands.get("sync")?.endsWith("npm run sync:regions"), "sync:regions va in fondo alla catena, dopo il catalogo che state-spending-regions legge");
});
