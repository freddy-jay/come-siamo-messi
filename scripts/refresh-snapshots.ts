// L'aggiornamento dei dati che gira da solo ogni settimana (.github/workflows/refresh-data.yml).
//
// `npm run sync` si ferma alla prima fonte che non risponde, e quasi ogni settimana una non risponde.
// Qui ogni script della catena gira per conto suo: se fallisce, i suoi snapshot tornano com'erano e
// si va avanti. Se alla fine qualche valore è cambiato si rigenerano frasi, immagini e meta, si lancia
// `npm run check` e si scrive il testo della pull request. Non fa commit e non tocca la rete di GitHub:
// quello è compito del workflow.
//
//   node scripts/refresh-snapshots.ts --out <cartella>                    tutta la catena
//   node scripts/refresh-snapshots.ts --out <cartella> --only sync-debt   solo alcuni script, separati da virgola
//
// In <cartella>: body.md (la pull request) e commit.txt, solo se c'è qualcosa di nuovo; sources.md sempre.
// Con GITHUB_OUTPUT nell'ambiente vi scrive changed, ready (il controllo è verde) e title.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ScriptError } from "./errors.ts";
import { isRecord } from "./guards.ts";
import { changesSince, renderChanges, type SnapshotFile } from "./snapshot-report.ts";

const REPO_ROOT = fileURLToPath(new URL("../", import.meta.url));
const DATA_DIR = join(REPO_ROOT, "public/data");
const MINUTE = 60_000;
const SOURCE_TIMEOUT = 30 * MINUTE;
const STEP_TIMEOUT = 30 * MINUTE;
const MAX_REASON = 260;

// Script che leggono lo stesso dataset e finiscono sulla stessa pagina: se uno fallisce, anche l'altro torna
// com'era, altrimenti la pagina mostrerebbe due edizioni diverse dello stesso totale (skill syncing-data, tabella).
const TOGETHER = [["sync-come-va", "sync-tax-items"]] as const;

// Gli snapshot da cui build:relief disegna le immagini ferme delle mappe.
const RELIEF_FILES: ReadonlySet<SnapshotFile> = new Set([
  "population-grid.json",
  "income-map.json",
  "italians-abroad.json",
  "comuni.json",
  "comuni-elenco.json",
  "comuni-transfers.json"
]);

// Gli script di sincronizzazione che `npm run <name>` esegue, nell'ordine, seguendo i comandi npm richiamati.
export function syncChain(commands: Readonly<Record<string, unknown>>, name = "sync"): string[] {
  const command = commands[name];
  if (typeof command !== "string") throw new ScriptError(`package.json: lo script ${name} non esiste`);
  return command.split("&&").flatMap(part => {
    const step = part.trim();
    const script = /^node scripts\/(sync-[\w-]+)\.ts$/.exec(step)?.[1];
    if (script !== undefined) return [script];
    const nested = /^npm run (sync:[\w-]+)$/.exec(step)?.[1];
    return nested === undefined ? [] : syncChain(commands, nested);
  });
}

// La riga che spiega un fallimento: la causa che Node scrive sotto «fetch failed», altrimenti la prima che
// nomina un errore, altrimenti l'ultima scritta. Il testo può
// venire dalla fonte, quindi si toglie ciò che in Markdown uscirebbe dal codice, e si accorcia.
export function failureReason(output: string): string {
  const lines = output
    .split("\n")
    .map(line => line.trim())
    .filter(line => line !== "");
  const cause = lines.find(text => text.startsWith("[cause]: "))?.slice("[cause]: ".length);
  const line = cause ?? lines.find(text => /^\[?(?:\w*Error\b|Uncaught\b)/.test(text)) ?? lines.at(-1) ?? "nessun messaggio";
  // L'inizio del corpo ricevuto è quasi sempre l'intestazione di una pagina HTML: sta nel log, qui non aiuta.
  const clean = line.replace(/\.? Inizio del corpo: .*$/, "").replace(/[`\s]+/g, " ");
  return clean.length > MAX_REASON ? `${clean.slice(0, MAX_REASON)}…` : clean;
}

export interface SourceFailure {
  readonly script: string;
  readonly reason: string;
}

export function renderSources(total: number, failures: readonly SourceFailure[]): string {
  if (failures.length === 0) return `Tutti i ${total} script di sincronizzazione sono riusciti.`;
  const rows = failures.map(({ script, reason }) => `- \`${script}\`: \`${reason}\``);
  return [`Script riusciti: ${total - failures.length} su ${total}. Questi no, e i loro dati restano quelli di prima:`, "", ...rows].join("\n");
}

export interface LeadChange {
  readonly page: string;
  readonly before: string;
  readonly after: string;
}

// Il testo fra i tag: si raccolgono i tratti senza «<» né «>», così nel testo della PR non può restare un tag.
function visibleText(html: string): string {
  return [...`>${html}<`.matchAll(/>([^<>]*)(?=<)/g)]
    .map(([, text = ""]) => text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

// Le frasi di risposta di una pagina: i paragrafi con classe `…lead`, senza i tag.
export function leadSentences(html: string): string[] {
  return [...html.matchAll(/<p[^>]*class="[^"]*\blead\b[^"]*"[^>]*>([\s\S]*?)<\/p>/g)].map(([, inner = ""]) => visibleText(inner));
}

export function leadChanges(page: string, before: string, after: string): LeadChange[] {
  const newer = leadSentences(after);
  return leadSentences(before).flatMap((sentence, index) => {
    const next = newer[index] ?? "";
    return next === sentence ? [] : [{ page, before: sentence, after: next }];
  });
}

export interface CheckResult {
  readonly ready: boolean;
  // «782 test, 0 falliti», oppure il passo che si è fermato con la coda del suo output.
  readonly summary: string;
}

export interface PullRequestText {
  readonly table: string;
  readonly leads: readonly LeadChange[];
  readonly sources: string;
  readonly check: CheckResult;
}

export function renderBody({ table, leads, sources, check }: PullRequestText): string {
  const sentences =
    leads.length === 0
      ? ["Nessuna frase di risposta è cambiata."]
      : leads.flatMap(({ page, before, after }) => [`**${page}**`, `- prima: «${before}»`, `- dopo: «${after}»`, ""]);
  return [
    "## Cosa cambia",
    "",
    "Aggiornamento automatico dei dati (`.github/workflows/refresh-data.yml`). Nessun file di codice cambia.",
    "",
    table,
    "",
    "### Frasi di risposta cambiate (pagine italiane)",
    "",
    ...sentences,
    "",
    "## Verifica",
    "",
    check.ready ? `- \`npm run check\` verde: ${check.summary}` : `- **Da sistemare prima del merge.** ${check.summary}`,
    "- Suite e2e e controllo visivo: non eseguiti.",
    "",
    "## Fonti",
    "",
    sources,
    "",
    "## Prima del merge",
    "",
    "- [ ] «Approve workflows to run» in fondo alla PR: GitHub fa partire `check` solo dopo questo clic, perché la PR l'ha aperta un workflow",
    "- [ ] Etichetta `e2e`, una volta",
    "- [ ] OK del proprietario",
    ""
  ].join("\n");
}

type DataFiles = ReadonlyMap<string, Buffer>;

function readData(): DataFiles {
  return new Map(readdirSync(DATA_DIR, { encoding: "utf8" }).map(name => [name, readFileSync(join(DATA_DIR, name))]));
}

// Rimette i file cambiati dopo `saved`: uno script con più snapshot può fallire dopo averne scritto uno.
function restoreData(saved: DataFiles): void {
  for (const name of readData().keys()) if (!saved.has(name)) rmSync(join(DATA_DIR, name));
  for (const [name, content] of saved) writeFileSync(join(DATA_DIR, name), content);
}

interface RunResult {
  readonly ok: boolean;
  readonly output: string;
}

function run(command: string, args: readonly string[], timeout: number): RunResult {
  const result = spawnSync(command, args, { cwd: REPO_ROOT, encoding: "utf8", timeout, maxBuffer: 256 * 1024 * 1024 });
  const output = `${result.stdout}\n${result.stderr}`;
  process.stdout.write(`${output}\n`);
  const stopped = result.error === undefined ? "" : `\nError: ${command} ${args.join(" ")}: ${result.error.message}`;
  return { ok: result.status === 0, output: `${output}${stopped}` };
}

function runSource(script: string): SourceFailure | null {
  console.log(`\n== ${script}`);
  const saved = readData();
  const result = run("node", [`scripts/${script}.ts`], SOURCE_TIMEOUT);
  if (result.ok) return null;
  restoreData(saved);
  return { script, reason: failureReason(result.output) };
}

function runSources(chain: readonly string[]): SourceFailure[] {
  const failures: SourceFailure[] = [];
  for (const script of chain) {
    if (TOGETHER.some(pair => pair.some(name => name === script))) continue;
    const failure = runSource(script);
    if (failure !== null) failures.push(failure);
  }
  for (const pair of TOGETHER) {
    const members = pair.filter(name => chain.includes(name));
    const saved = readData();
    const failed = members.flatMap(name => runSource(name) ?? []);
    if (failed.length === 0) continue;
    restoreData(saved);
    const names = failed.map(({ script }) => script).join(", ");
    failures.push(
      ...failed,
      ...members
        .filter(name => !failed.some(({ script }) => script === name))
        .map(script => ({ script, reason: `riuscito, ma si aggiorna solo insieme a ${names}` }))
    );
  }
  return failures;
}

function rebuildAndCheck(files: readonly SnapshotFile[]): CheckResult {
  const relief = files.some(file => RELIEF_FILES.has(file)) ? ["build:relief"] : [];
  for (const step of [...relief, "build:leads", "build:social", "check"]) {
    // Solo le immagini con cifre nuove: ridisegnate su un'altra macchina cambierebbero tutte di qualche byte.
    const extra = step === "build:social" ? ["--", "--changed"] : [];
    console.log(`\n== npm run ${step}`);
    const { ok, output } = run("npm", ["run", step, ...extra], STEP_TIMEOUT);
    if (!ok) {
      const failed = [...new Set(output.split("\n").filter(line => line.startsWith("✖ ") && !line.startsWith("✖ failing")))].slice(0, 20);
      const tail = failed.length > 0 ? failed : [failureReason(output)];
      return { ready: false, summary: [`\`npm run ${step}\` fallisce:`, "", "```", ...tail.map(line => line.replaceAll("`", "'")), "```"].join("\n") };
    }
    if (step === "check") return { ready: true, summary: `${/ℹ pass (\d+)/.exec(output)?.[1] ?? "?"} test su ${/ℹ tests (\d+)/.exec(output)?.[1] ?? "?"}` };
  }
  throw new ScriptError("il controllo non è partito");
}

function committed(path: string): string {
  return execFileSync("git", ["show", `HEAD:${path}`], { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function changedLeads(): LeadChange[] {
  const files = execFileSync("git", ["diff", "--name-only", "HEAD", "--", "public/*.html"], { cwd: REPO_ROOT, encoding: "utf8" })
    .split("\n")
    .filter(file => /^public\/[\w-]+\.html$/.test(file));
  return files.flatMap(file => {
    const page = file.replace(/^public/, "").replace(/\.html$/, "");
    return leadChanges(page === "/index" ? "/" : page, committed(file), readFileSync(join(REPO_ROOT, file), "utf8"));
  });
}

function setOutputs(outputs: Readonly<Record<string, string>>): void {
  const lines = Object.entries(outputs).map(([key, value]) => `${key}=${value}\n`);
  console.log(`\n${lines.join("")}`);
  const target = process.env["GITHUB_OUTPUT"];
  if (target !== undefined && target !== "") appendFileSync(target, lines.join(""));
}

function main(): void {
  const { values } = parseArgs({ options: { out: { type: "string" }, only: { type: "string" } } });
  if (values.out === undefined) throw new ScriptError("indica la cartella dei testi con --out <cartella>");
  mkdirSync(values.out, { recursive: true });
  const manifest: unknown = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
  if (!isRecord(manifest) || !isRecord(manifest["scripts"])) throw new ScriptError("package.json senza scripts");
  const chain = syncChain(manifest["scripts"]);
  const only = values.only?.split(",");
  const unknown = only?.find(name => !chain.includes(name));
  if (unknown !== undefined) throw new ScriptError(`${unknown} non è nella catena di npm run sync`);
  const selected = chain.filter(name => only?.includes(name) ?? true);

  const failures = runSources(selected);
  const sources = renderSources(selected.length, failures);
  writeFileSync(join(values.out, "sources.md"), `${sources}\n`);
  for (const { script, reason } of failures) console.log(`::warning title=${script}::${reason}`);

  const changes = changesSince("HEAD");
  if (changes.length === 0) {
    setOutputs({ changed: "false" });
    return;
  }
  const check = rebuildAndCheck(changes.map(({ file }) => file));
  const table = renderChanges(changes);
  const title = `data: aggiornamento settimanale degli snapshot (${new Date().toISOString().slice(0, 10)})`;
  writeFileSync(join(values.out, "body.md"), renderBody({ table, leads: changedLeads(), sources, check }));
  const verified = check.ready ? `npm run check (${check.summary})` : "none (npm run check fallisce, vedi la PR)";
  writeFileSync(join(values.out, "commit.txt"), `${title}\n\n${table}\n\n${sources}\n\nVerified: ${verified}\n`);
  setOutputs({ changed: "true", ready: String(check.ready), title });
}

const entryPoint = process.argv[1];
if (entryPoint !== undefined && entryPoint !== "" && import.meta.url === pathToFileURL(entryPoint).href) main();
