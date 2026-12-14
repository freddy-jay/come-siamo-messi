// Toglie da src/site/i18n/en.ts le chiavi che nessun modulo usa più (le stesse che test/i18n.test.ts
// segnala): da eseguire dopo aver tolto o riscritto un testo in ``t`…` ``. Toglie solo le voci delle
// chiavi da togliere; il resto del file resta com'è.
import { readFileSync, writeFileSync } from "node:fs";
import { allKeys } from "./i18n-keys.ts";
import { EN } from "../src/site/i18n/en.ts";

function pruneEnglish(): void {
  const path = new URL("../src/site/i18n/en.ts", import.meta.url);
  const used = new Set(allKeys());
  const stale = new Set(Object.keys(EN).filter(key => !used.has(key)));
  const text = readFileSync(path, "utf8");
  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(newline);
  // Una voce sta su una riga, o su due quando prettier manda il valore a capo («"chiave":» da sola).
  const kept: string[] = [];
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at] ?? "";
    // Prettier scrive la chiave fra apici singoli quando contiene virgolette doppie (un href).
    const match = /^\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[A-Za-z_$][\w$]*):( |$)/.exec(line);
    const rawKey = match?.[1];
    const key: unknown =
      rawKey === undefined ? null : rawKey.startsWith('"') ? JSON.parse(rawKey) : rawKey.startsWith("'") ? rawKey.slice(1, -1).replace(/\\(.)/g, "$1") : rawKey;
    if (typeof key === "string" && stale.has(key)) {
      if (match?.[2] === "") at += 1;
      continue;
    }
    kept.push(line);
  }
  // L'ultima voce non ha la virgola finale: se è stata tolta, la toglie alla nuova ultima.
  const close = kept.findIndex(line => line.startsWith("};"));
  const last = kept[close - 1];
  if (last !== undefined) kept[close - 1] = last.replace(/,$/, "");
  writeFileSync(path, kept.join(newline));
  process.stdout.write(`${String(stale.size)} chiavi tolte da src/site/i18n/en.ts\n`);
}

pruneEnglish();
