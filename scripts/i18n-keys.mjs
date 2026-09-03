// Elenca le chiavi di traduzione di public/app.js: ogni t`…` diventa la chiave
// che calcola t() a runtime (parti fisse unite da {0}, {1}…). Lo usa
// test/i18n.test.mjs per verificare che public/i18n/en.js le copra tutte;
// da riga di comando stampa le chiavi (o solo quelle mancanti, con --missing).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const IDENTIFIER_CHAR = /[\w$.]/;

export function extractKeys(source) {
  const keys = [];
  let index = source.indexOf("t`");
  while (index !== -1) {
    if ((index === 0 || !IDENTIFIER_CHAR.test(source[index - 1])) && !inLineComment(source, index)) {
      const template = readTemplate(source, index + 2);
      keys.push(template.key);
      index = source.indexOf("t`", template.end);
    } else {
      index = source.indexOf("t`", index + 2);
    }
  }
  return keys;
}

// Un t`…` citato in un commento // non è una chiave.
function inLineComment(source, index) {
  const lineStart = source.lastIndexOf("\n", index) + 1;
  return source.slice(lineStart, index).trimStart().startsWith("//");
}

// Legge un template dal carattere dopo il backtick di apertura fino a quello di
// chiusura; ogni ${…} diventa un segnaposto numerato.
function readTemplate(source, start) {
  let key = "";
  let slot = 0;
  let index = start;
  while (index < source.length) {
    const char = source[index];
    if (char === "\\") {
      key += unescape(source[index + 1]);
      index += 2;
    } else if (char === "`") {
      return { key, end: index + 1 };
    } else if (char === "$" && source[index + 1] === "{") {
      index = skipExpression(source, index + 2);
      key += `{${slot}}`;
      slot += 1;
    } else {
      key += char;
      index += 1;
    }
  }
  throw new Error(`template non chiuso alla posizione ${start}`);
}

function unescape(char) {
  if (char === "n") return "\n";
  if (char === "t") return "\t";
  return char;
}

// Salta un'espressione ${…} (parentesi graffe, stringhe e template annidati
// compresi) e restituisce l'indice dopo la graffa di chiusura.
function skipExpression(source, start) {
  let depth = 1;
  let index = start;
  while (index < source.length) {
    const char = source[index];
    if (char === "`") {
      index = readTemplate(source, index + 1).end;
      continue;
    }
    if (char === "\"" || char === "'") {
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
  throw new Error(`espressione non chiusa alla posizione ${start}`);
}

function skipString(source, start) {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === "\\") index += 2;
    else if (source[index] === quote) return index + 1;
    else index += 1;
  }
  throw new Error(`stringa non chiusa alla posizione ${start}`);
}

export function appKeys() {
  const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  return [...new Set(extractKeys(source))];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { EN } = await import("../public/i18n/en.js");
  const onlyMissing = process.argv.includes("--missing");
  const keys = appKeys().filter(key => !onlyMissing || !(key in EN));
  process.stdout.write(JSON.stringify(Object.fromEntries(keys.map(key => [key, EN[key] ?? ""])), null, 2) + "\n");
}
