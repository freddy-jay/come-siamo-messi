import { must } from "../src/site/errors.ts";

// Le regole di public/styles.css lette come testo, per i test che tengono le regole del design
// system (titoli per ruolo, un anello di fuoco solo, la forma dei controlli). Non è un parser CSS:
// basta per un foglio che annida regole solo dentro le media query e non mette graffe nelle stringhe.
export interface CssRule {
  readonly selector: string;
  readonly body: string;
}

// Le regole senza commenti, anche quelle dentro le media query: selettore e corpo.
export function cssRules(css: string): CssRule[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({
    selector: must(match[1], "selettore").trim().replace(/\s+/g, " "),
    body: must(match[2], "corpo della regola")
  }));
}

// I selettori di un elenco, separati dalle virgole che non stanno dentro :is(…) o :where(…).
export function selectorList(selector: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of selector) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  parts.push(current.trim());
  return parts;
}

// Le dichiarazioni del corpo di una regola, nell'ordine in cui sono scritte: [proprietà, valore].
// Un valore con un punto e virgola dentro (un data: URI) esce spezzato: chi cerca una proprietà
// per nome non incontra i pezzi.
export function declarations(body: string): [string, string][] {
  return body
    .split(";")
    .map(item => item.trim())
    .filter(item => item.includes(":"))
    .map(item => {
      const colon = item.indexOf(":");
      return [item.slice(0, colon).trim(), item.slice(colon + 1).trim()];
    });
}
