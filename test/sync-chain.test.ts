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

// Gli script `sync-*.ts` che un comando npm esegue, nell'ordine in cui partono e con le ripetizioni:
// direttamente (`node scripts/sync-x.ts`) o passando da un altro comando npm
// (`npm run sync:regions`). `branch` sono i comandi aperti per arrivare qui, e serve solo a
// riconoscere un comando che richiama se stesso: un elenco dei comandi già visti, in comune fra i
// rami, nascondeva lo stesso comando richiamato due volte (e con lui i suoi script, eseguiti due
// volte contro BDAP).
function syncScriptsRunBy(name: string, commands: ReadonlyMap<string, string>, branch: readonly string[] = []): string[] {
  if (branch.includes(name)) throw new SnapshotShapeError(PACKAGE_PATH, `Lo script npm ${name} richiama se stesso: ${[...branch, name].join(" > ")}`);
  const command = commands.get(name);
  if (command === undefined) throw new SnapshotShapeError(PACKAGE_PATH, `Lo script npm ${name} non esiste`);
  const opened = [...branch, name];
  return command.split("&&").flatMap(part => {
    const step = part.trim();
    const npmName = /^npm run ([\w:-]+)$/.exec(step)?.[1];
    if (npmName !== undefined) return syncScriptsRunBy(npmName, commands, opened);
    const scriptFile = /^node scripts\/(sync-[\w-]+\.ts)$/.exec(step)?.[1];
    return scriptFile === undefined ? [] : [scriptFile];
  });
}

// Gli script che la catena esegue più di una volta: in un giro girerebbero due volte.
function repeatedScripts(chain: readonly string[]): string[] {
  return [...new Set(chain.filter((script, index) => chain.indexOf(script) !== index))];
}

void test("syncScriptsRunBy segue anche i comandi npm richiamati dalla catena", () => {
  const commands = new Map([
    ["sync", "node scripts/sync-a.ts && npm run sync:b && node scripts/sync-d.ts"],
    ["sync:b", "node scripts/sync-b.ts && node scripts/sync-c.ts"],
    ["build", "node scripts/build-site.ts"]
  ]);
  assert.deepEqual(syncScriptsRunBy("sync", commands), ["sync-a.ts", "sync-b.ts", "sync-c.ts", "sync-d.ts"]);
  assert.deepEqual(syncScriptsRunBy("build", commands), []);
  assert.deepEqual(repeatedScripts(syncScriptsRunBy("sync", commands)), []);
});

void test("un comando richiamato due volte dalla catena ripete i suoi script, e si vede", () => {
  // `sync:regions` due volte di seguito: con un elenco dei comandi già visti la seconda sarebbe sparita.
  const twice = new Map([
    ["sync", "node scripts/sync-a.ts && npm run sync:regions && node scripts/sync-b.ts && npm run sync:regions"],
    ["sync:regions", "node scripts/sync-territorial-accounts.ts && node scripts/sync-state-spending-regions.ts"]
  ]);
  const chain = syncScriptsRunBy("sync", twice);
  assert.deepEqual(chain, [
    "sync-a.ts",
    "sync-territorial-accounts.ts",
    "sync-state-spending-regions.ts",
    "sync-b.ts",
    "sync-territorial-accounts.ts",
    "sync-state-spending-regions.ts"
  ]);
  assert.deepEqual(repeatedScripts(chain), ["sync-territorial-accounts.ts", "sync-state-spending-regions.ts"]);

  // Lo stesso comando raggiunto da due rami diversi (un rombo) è una ripetizione come le altre.
  const diamond = new Map([
    ["sync", "npm run sync:left && npm run sync:right"],
    ["sync:left", "npm run sync:shared"],
    ["sync:right", "npm run sync:shared"],
    ["sync:shared", "node scripts/sync-shared.ts"]
  ]);
  assert.deepEqual(repeatedScripts(syncScriptsRunBy("sync", diamond)), ["sync-shared.ts"]);

  // Uno script chiamato due volte di seguito direttamente.
  assert.deepEqual(repeatedScripts(syncScriptsRunBy("sync", new Map([["sync", "node scripts/sync-a.ts && node scripts/sync-a.ts"]]))), ["sync-a.ts"]);
});

void test("un comando npm che richiama se stesso, anche passando da altri, ferma il controllo invece di girare all'infinito", () => {
  const loop = new Map([
    ["sync", "node scripts/sync-a.ts && npm run sync:one"],
    ["sync:one", "npm run sync:two"],
    ["sync:two", "npm run sync:one"]
  ]);
  assert.throws(() => syncScriptsRunBy("sync", loop), /sync:one > sync:two > sync:one/);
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
  assert.deepEqual(repeatedScripts(chain), [], "uno script compare più di una volta nella catena: girerebbe due volte per giro");
  assert.equal(chain[0], "sync-catalog.ts", "gli altri script BDAP leggono catalog.json: il catalogo va rifatto per primo");
});

void test("sync:regions esegue i due snapshot della pagina Regioni e npm run sync lo richiama", () => {
  const commands = packageScripts();
  assert.deepEqual(syncScriptsRunBy("sync:regions", commands), ["sync-territorial-accounts.ts", "sync-state-spending-regions.ts"]);
  // Le frasi d'apertura (npm run build:leads, #44) si riscrivono dopo l'ultimo snapshot: dopo
  // sync:regions c'è solo quel passo, che non scarica niente. Fra gli script di sync, i due della
  // pagina Regioni restano gli ultimi, dopo il catalogo che state-spending-regions legge.
  assert.ok(commands.get("sync")?.includes("npm run sync:regions"), "npm run sync richiama sync:regions");
  assert.equal(syncScriptsRunBy("sync", commands).at(-1), "sync-state-spending-regions.ts", "sync:regions va in fondo alla catena degli scaricamenti");
});
