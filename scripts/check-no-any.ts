// Le scappatoie dal controllo dei tipi che eslint e tsc non vedono, o vedono solo in
// parte: any scritto in un'asserzione o in un commento JSDoc, @ts-ignore, un doppio cast
// "as unknown as". Chi ne ha bisogno davvero lo dichiara: @ts-expect-error con il motivo
// sulla stessa riga dopo " -- " è l'unica forma ammessa, così grep trova ogni eccezione.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

export interface EscapeHatch {
  readonly line: number;
  readonly rule: string;
  readonly text: string;
}

const RULES: readonly { readonly rule: string; readonly pattern: RegExp }[] = [
  { rule: "@ts-ignore", pattern: /@ts-ignore\b/ },
  { rule: "@ts-nocheck", pattern: /@ts-nocheck\b/ },
  { rule: "@ts-expect-error senza motivo (' -- perché')", pattern: /@ts-expect-error(?!.*\s--\s\S)/ },
  { rule: "any in JSDoc", pattern: /\{\s*(any|\*|Object|Function)\s*\}/ },
  // Un membro che si chiama any (`AbortSignal.any([...])`) è un metodo della piattaforma, non un
  // tipo: il punto davanti lo distingue. `any` come tipo non ha mai un punto davanti.
  { rule: "any esplicito", pattern: /(?<![\w$.])any(?![\w$])(?!\s*[:=]\s*["'`])/ },
  { rule: "doppio cast as unknown as", pattern: /\bas unknown as\b/ }
] as const;

// Le stringhe non contano: "any" dentro un testo per il lettore non è un tipo.
function withoutStrings(line: string): string {
  return line.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
}

export function scanForEscapes(source: string): EscapeHatch[] {
  const found: EscapeHatch[] = [];
  source.split("\n").forEach((line, index) => {
    const code = line.trimStart().startsWith("//") || line.trimStart().startsWith("*") ? line : withoutStrings(line);
    // Una riga, una segnalazione: la prima regola che la coglie è quella più specifica.
    const hit = RULES.find(({ pattern }) => pattern.test(code));
    if (hit !== undefined) found.push({ line: index + 1, rule: hit.rule, text: line.trim() });
  });
  return found;
}

const ROOT = new URL("../", import.meta.url);
const SCANNED_DIRECTORIES = ["src", "scripts", "test"] as const;

export function projectTypeScriptFiles(): string[] {
  const files: string[] = ["server.ts"];
  for (const directory of SCANNED_DIRECTORIES) {
    for (const file of readdirSync(fileURLToPath(new URL(`${directory}/`, ROOT)), { recursive: true })) {
      const relative = `${directory}/${String(file).replaceAll("\\", "/")}`;
      if (relative.endsWith(".ts")) files.push(relative);
    }
  }
  return files.sort();
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let total = 0;
  for (const file of projectTypeScriptFiles()) {
    if (file === "scripts/check-no-any.ts" || file === "test/check-no-any.test.ts") continue;
    for (const hit of scanForEscapes(readFileSync(new URL(file, ROOT), "utf8"))) {
      total += 1;
      process.stdout.write(`${file}:${hit.line}: ${hit.rule}: ${hit.text}\n`);
    }
  }
  process.stdout.write(total === 0 ? "nessuna scappatoia dai tipi\n" : `${total} scappatoie dai tipi\n`);
  process.exitCode = total === 0 ? 0 : 1;
}
