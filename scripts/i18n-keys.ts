// Elenca le chiavi di traduzione dei moduli del sito: ogni t`…` diventa la chiave
// che calcola t() a runtime (parti fisse unite da {0}, {1}…). Lo usa
// test/i18n.test.ts per verificare che src/site/i18n/en.ts le copra tutte;
// da riga di comando stampa le chiavi (o solo quelle mancanti, con --missing).
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isCatalogSnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";
import { siteSource } from "./site-modules.ts";

const IDENTIFIER_CHAR = /[\w$.]/;

// Un template letto: la chiave con i segnaposto e l'indice del carattere dopo il
// backtick di chiusura, da cui riprende la scansione.
interface TemplateRead {
  readonly key: string;
  readonly end: number;
}

export function extractKeys(source: string): string[] {
  const keys: string[] = [];
  let index = source.indexOf("t`");
  while (index !== -1) {
    if (isTaggedTemplate(source, index) && !inLineComment(source, index)) {
      const template = readTemplate(source, index + 2, keys);
      keys.push(template.key);
      index = source.indexOf("t`", template.end);
    } else {
      index = source.indexOf("t`", index + 2);
    }
  }
  return keys;
}

// "t`" è un tag solo se prima non c'è un identificatore (fmt`…`, obj.t`…` non lo sono).
function isTaggedTemplate(source: string, index: number): boolean {
  return index === 0 || !IDENTIFIER_CHAR.test(source.charAt(index - 1));
}

// Un t`…` citato in un commento // non è una chiave.
function inLineComment(source: string, index: number): boolean {
  const lineStart = source.lastIndexOf("\n", index) + 1;
  return source.slice(lineStart, index).trimStart().startsWith("//");
}

// Legge un template dal carattere dopo il backtick di apertura fino a quello di
// chiusura; ogni ${…} diventa un segnaposto numerato.
function readTemplate(source: string, start: number, keys: string[]): TemplateRead {
  let key = "";
  let slot = 0;
  let index = start;
  while (index < source.length) {
    const char = source.charAt(index);
    if (char === "\\") {
      const escaped = unescape(source, index + 1);
      key += escaped.text;
      index = escaped.end;
    } else if (char === "\r") {
      // Nel valore cotto di un template ogni a capo è \n, anche se il file ha \r\n o \r.
      key += "\n";
      index += source.charAt(index + 1) === "\n" ? 2 : 1;
    } else if (char === "`") {
      return { key, end: index + 1 };
    } else if (char === "$" && source.charAt(index + 1) === "{") {
      index = skipExpression(source, index + 2, keys);
      key += `{${slot}}`;
      slot += 1;
    } else {
      key += char;
      index += 1;
    }
  }
  throw new ScriptError(`template non chiuso alla posizione ${start}`);
}

// Una sequenza di escape letta come la legge JavaScript: il testo che produce e l'indice da cui
// riprendere. \u00a0 (lo spazio indivisibile fra una cifra e la sua unità, "324\u00a0mila") deve
// diventare lo stesso carattere che t() trova nella chiave a runtime, non le cinque lettere
// "u00a0": altrimenti la chiave estratta e quella di src/site/i18n/en.ts non coincidono.
interface EscapeRead {
  readonly text: string;
  readonly end: number;
}

// Gli escape di un carattere solo, come li cuoce JavaScript in un template.
const SINGLE_ESCAPES: Readonly<Record<string, string>> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v" };
const DIGIT = /[0-9]/;

// Il valore "cotto" della sequenza, quello che t() riceve a runtime, secondo la grammatica di
// TemplateEscapeSequence: \xHH, \uHHHH, \u{…} fino a 10FFFF, \0 non seguito da una cifra, il
// backslash prima di un a capo (continuazione di riga: non produce nulla) e, per ogni altro
// carattere, il carattere stesso. Le forme che in un template non hanno valore cotto (\1, \x4,
// \u{110000}) fermano l'estrazione: a runtime t riceverebbe undefined, non una chiave.
function unescape(source: string, start: number): EscapeRead {
  const char = source.charAt(start);
  const single = SINGLE_ESCAPES[char];
  if (single !== undefined) return { text: single, end: start + 1 };
  if (char === "\r") return { text: "", end: source.charAt(start + 1) === "\n" ? start + 2 : start + 1 };
  if (char === "\n" || char === "\u2028" || char === "\u2029") return { text: "", end: start + 1 };
  if (char === "0" && !DIGIT.test(source.charAt(start + 1))) return { text: "\0", end: start + 1 };
  if (DIGIT.test(char)) throw new ScriptError(`escape numerico \\${char} non ammesso in un template alla posizione ${start}`);
  if (char === "x") {
    const hex = /^[0-9a-fA-F]{2}/.exec(source.slice(start + 1, start + 3));
    if (!hex) throw new ScriptError(`escape \\x incompleto alla posizione ${start}`);
    return { text: String.fromCharCode(Number.parseInt(hex[0], 16)), end: start + 3 };
  }
  if (char === "u") return unicodeEscape(source, start);
  return { text: char, end: start + 1 };
}

// \uHHHH oppure \u{H…}: la seconda forma arriva fino a 10FFFF e può stare fuori dal piano base
// (un'emoji è una coppia di surrogati nella stringa, come la scrive String.fromCodePoint).
function unicodeEscape(source: string, start: number): EscapeRead {
  const braced = /^\{([0-9a-fA-F]+)\}/.exec(source.slice(start + 1));
  const digits = braced?.[1];
  if (braced && digits !== undefined) {
    const codePoint = Number.parseInt(digits, 16);
    if (codePoint > 0x10ffff) throw new ScriptError(`escape \\u{${digits}} oltre 10FFFF alla posizione ${start}`);
    return { text: String.fromCodePoint(codePoint), end: start + 1 + braced[0].length };
  }
  const hex = /^[0-9a-fA-F]{4}/.exec(source.slice(start + 1, start + 5));
  if (!hex) throw new ScriptError(`escape \\u incompleto alla posizione ${start}`);
  return { text: String.fromCharCode(Number.parseInt(hex[0], 16)), end: start + 5 };
}

// Salta un'espressione ${…} (parentesi graffe, stringhe e template annidati
// compresi) e restituisce l'indice dopo la graffa di chiusura.
function skipExpression(source: string, start: number, keys: string[]): number {
  let depth = 1;
  let index = start;
  while (index < source.length) {
    const char = source.charAt(index);
    if (char === "`") {
      // Un t`…` dentro l'espressione è una chiave a sua volta (${t`dentro`}).
      const tagged = source.charAt(index - 1) === "t" && isTaggedTemplate(source, index - 1);
      const template = readTemplate(source, index + 1, keys);
      if (tagged) keys.push(template.key);
      index = template.end;
      continue;
    }
    if (char === '"' || char === "'") {
      index = skipString(source, index);
      continue;
    }
    if (char === "{") depth += 1;
    if (char === "}") {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
    index += 1;
  }
  throw new ScriptError(`espressione non chiusa alla posizione ${start}`);
}

function skipString(source: string, start: number): number {
  const quote = source.charAt(start);
  let index = start + 1;
  while (index < source.length) {
    if (source.charAt(index) === "\\") index += 2;
    else if (source.charAt(index) === quote) return index + 1;
    else index += 1;
  }
  throw new ScriptError(`stringa non chiusa alla posizione ${start}`);
}

export function appKeys(): string[] {
  return [...new Set(extractKeys(siteSource()))];
}

// Etichette inferite dal portale in catalog.json (temi, tipi di contenuto, cadenze):
// il portale le mostra tramite dataLabel(), quindi vanno tradotte come la copia.
export function catalogKeys(): string[] {
  const source = new URL("../public/data/catalog.json", import.meta.url);
  // Il JSON letto dal disco entra come unknown: la guardia condivisa controlla le chiavi
  // di primo livello prima che l'estrazione le dia per buone.
  const catalog: unknown = JSON.parse(readFileSync(source, "utf8"));
  if (!isCatalogSnapshot(catalog)) {
    throw new SnapshotShapeError(fileURLToPath(source), "Il catalogo pubblicato non ha la forma attesa: servono source, quality, stats, datasets e families.");
  }
  const keys = new Set<string>();
  for (const entry of [...catalog.stats.themes, ...catalog.stats.contentTypes]) keys.add(entry.name);
  for (const family of catalog.families) for (const cadence of family.cadences) keys.add(cadence);
  for (const dataset of catalog.datasets) {
    keys.add(dataset.theme);
    keys.add(dataset.contentType);
    if (dataset.temporal.cadence) keys.add(dataset.temporal.cadence);
  }
  return [...keys].filter(key => key.length > 0);
}

export function allKeys(): string[] {
  return [...new Set([...appKeys(), ...catalogKeys()])];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { EN } = await import("../src/site/i18n/en.ts");
  const onlyMissing = process.argv.includes("--missing");
  const keys = allKeys().filter(key => !onlyMissing || !(key in EN));
  process.stdout.write(JSON.stringify(Object.fromEntries(keys.map(key => [key, EN[key] ?? ""])), null, 2) + "\n");
}
