// Scrive le voci del vocabolario dentro public/vocabolario.html e public/en/vocabolario.html.
//
// Le voci sono testo del portale e non dipendono da nessuno snapshot: se le disegnasse il
// JavaScript, la pagina arriverebbe vuota, con il piè di pagina a metà schermo, e salterebbe di
// quarantasei voci appena il modulo parte. Il testo resta scritto una volta sola, in
// src/site/vocabolario.ts (definizioni) e src/site/i18n/en.ts (inglese): questo script lo copia
// nell'HTML fra i due segnaposto, e test/vocabulary.test.ts fallisce se la copia non è più quella.
//
//   node scripts/build-vocabulary.ts
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { EN } from "../src/site/i18n/en.ts";
import type { Translate } from "../src/site/types.ts";
import { ScriptError } from "./errors.ts";
import { siteSource } from "./site-modules.ts";

export type VocabularyLanguage = "it" | "en";

export const VOCABULARY_START = "<!-- vocabolario:inizio (scritto da scripts/build-vocabulary.ts) -->";
export const VOCABULARY_END = "<!-- vocabolario:fine -->";

// Lo stesso t`…` del sito: in inglese la chiave si cerca in en.ts, in italiano è l'identità.
function translator(lang: VocabularyLanguage): Translate {
  return (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = lang === "en" ? (EN[key] ?? key) : key;
    return template.replace(/\{(\d+)\}/g, (_: string, index: string) => {
      const value: unknown = values[Number(index)] ?? "";
      return String(value);
    });
  };
}

// I nomi delle pagine vengono dal registro NAV_LINKS, letto dal sorgente come fa
// test/static-nav.test.ts: app/nav.ts in Node non si carica.
function navPages(lang: VocabularyLanguage): { readonly href: string; readonly label: string }[] {
  const block = /export const NAV_LINKS = \[([\s\S]*?)\] as const/.exec(siteSource())?.[1];
  if (block === undefined) throw new ScriptError("NAV_LINKS non trovato nei moduli del sito");
  return [...block.matchAll(/href: "([^"]+)",\s*group: "[^"]+",\s*label: t`([^`]+)`/g)].map(match => {
    const [, href, label] = match;
    if (href === undefined || label === undefined) throw new ScriptError("voce di NAV_LINKS illeggibile");
    return { href, label: lang === "en" ? (EN[label] ?? label) : label };
  });
}

// Gli indirizzi interni nella forma che il server risponde senza redirect: /en#conti, non
// /en/#conti (Vercel ha trailingSlash: false), come vuole test/indexing.test.ts.
function canonicalHref(lang: VocabularyLanguage): (path: string) => string {
  if (lang === "it") return path => path;
  return path => (path.startsWith("/#") ? `/en${path.slice(1)}` : `/en${path}`);
}

export interface StaticVocabulary {
  readonly lead: string;
  readonly body: string;
}

export async function staticVocabulary(lang: VocabularyLanguage): Promise<StaticVocabulary> {
  // vocabolario.ts usa numberArticle e localHref, che all'import leggono <html lang>: qui basta
  // un document finto, perché le voci non li usano (servono solo agli esempi, nel browser).
  if (!("document" in globalThis)) {
    Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true, writable: true, enumerable: true });
  }
  const { glossaryEntries, vocabularyLead, vocabularyMarkup } = await import("../src/site/vocabolario.ts");
  const t = translator(lang);
  const locale = lang === "en" ? "en-GB" : "it-IT";
  return {
    lead: vocabularyLead(t, glossaryEntries(t, locale)),
    body: vocabularyMarkup({ t, locale, pages: navPages(lang), href: canonicalHref(lang) })
  };
}

export function vocabularyPagePath(lang: VocabularyLanguage): URL {
  return new URL(lang === "en" ? "../public/en/vocabolario.html" : "../public/vocabolario.html", import.meta.url);
}

// L'HTML con le voci e la frase d'apertura aggiornate: fra i segnaposto e dentro data-vocabulary-lead.
export function withVocabulary(html: string, content: StaticVocabulary): string {
  const start = html.indexOf(VOCABULARY_START);
  const end = html.indexOf(VOCABULARY_END);
  if (start < 0 || end < start) throw new ScriptError("segnaposto del vocabolario mancanti nella pagina");
  const withBody = `${html.slice(0, start + VOCABULARY_START.length)}${content.body}${html.slice(end)}`;
  return withBody.replace(/<p data-vocabulary-lead>[\s\S]*?<\/p>/, `<p data-vocabulary-lead>${content.lead}</p>`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const lang of ["it", "en"] as const) {
    const path = vocabularyPagePath(lang);
    writeFileSync(path, withVocabulary(readFileSync(path, "utf8"), await staticVocabulary(lang)));
    process.stdout.write(`${path.pathname}: voci scritte\n`);
  }
}
