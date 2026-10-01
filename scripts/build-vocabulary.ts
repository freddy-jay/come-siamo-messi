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

// Le domande del sito sono il registro NAV_LINKS (con i gruppi di NAV_GROUPS), letto dal sorgente
// come fa test/static-nav.test.ts: app/nav.ts in Node non si carica, e qui servono tutte e due le
// lingue nello stesso processo.
interface NavPage {
  readonly href: string;
  readonly group: string;
  readonly label: string;
  readonly question: string;
}

function translateKey(lang: VocabularyLanguage, key: string): string {
  return lang === "en" ? (EN[key] ?? key) : key;
}

function navPages(lang: VocabularyLanguage): NavPage[] {
  const block = /export const NAV_LINKS = \[([\s\S]*?)\] as const/.exec(siteSource())?.[1];
  if (block === undefined) throw new ScriptError("NAV_LINKS non trovato nei moduli del sito");
  return [...block.matchAll(/href: "([^"]+)",\s*group: "([^"]+)",\s*label: t`([^`]+)`,\s*question: t`([^`]+)`/g)].map(match => {
    const [, href, group, label, question] = match;
    if (href === undefined || group === undefined || label === undefined || question === undefined) throw new ScriptError("voce di NAV_LINKS illeggibile");
    return { href, group, label: translateKey(lang, label), question: translateKey(lang, question) };
  });
}

function navGroupLabel(lang: VocabularyLanguage, id: string): string {
  const groups = /export const NAV_GROUPS = \[([\s\S]*?)\] as const/.exec(siteSource())?.[1] ?? "";
  const label = [...groups.matchAll(/\{ id: "([^"]+)", label: t`([^`]+)` \}/g)].find(match => match[1] === id)?.[2];
  if (label === undefined) throw new ScriptError(`gruppo ${id} non trovato in NAV_GROUPS`);
  return translateKey(lang, label);
}

// Il vocabolario non sta nel menu, quindi non ha un gruppo suo: in fondo propone le domande del
// gruppo «Lo Stato», dove si incontra la maggior parte delle sue parole (bilancio, debito, lavoro).
export const VOCABULARY_RELATED_GROUP = "stato";
export const RELATED_START = "<!-- domande:inizio (scritto da scripts/build-vocabulary.ts) -->";
export const RELATED_END = "<!-- domande:fine -->";

// Lo stesso markup di renderRelatedQuestions() in src/site/app/nav.ts, che sulle altre pagine lo
// disegna nel browser: qui sta nell'HTML, così il piè di pagina non scende quando parte il codice.
function relatedQuestions(lang: VocabularyLanguage, href: (path: string) => string): string {
  const others = navPages(lang).filter(page => page.group === VOCABULARY_RELATED_GROUP);
  const title = translateKey(lang, "Altre domande");
  const cards = others.map(page => `<a href="${href(page.href)}"><span>${page.label}</span><h3>${page.question}</h3></a>`).join("");
  return `<section class="related-questions" aria-label="${title}"><p class="eyebrow"><span></span> ${title} · ${navGroupLabel(lang, VOCABULARY_RELATED_GROUP)}</p><div class="next-grid">${cards}</div></section>`;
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
  readonly related: string;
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
    body: vocabularyMarkup({ t, locale, pages: navPages(lang), href: canonicalHref(lang) }),
    related: relatedQuestions(lang, canonicalHref(lang))
  };
}

export function vocabularyPagePath(lang: VocabularyLanguage): URL {
  return new URL(lang === "en" ? "../public/en/vocabolario.html" : "../public/vocabolario.html", import.meta.url);
}

// L'HTML con le voci, le altre domande e la frase d'apertura aggiornate: fra i segnaposto e dentro
// data-vocabulary-lead.
function between(html: string, start: string, end: string, content: string): string {
  const from = html.indexOf(start);
  const to = html.indexOf(end);
  if (from < 0 || to < from) throw new ScriptError(`segnaposto ${start} mancante nella pagina`);
  return `${html.slice(0, from + start.length)}${content}${html.slice(to)}`;
}

export function withVocabulary(html: string, content: StaticVocabulary): string {
  const withBody = between(between(html, VOCABULARY_START, VOCABULARY_END, content.body), RELATED_START, RELATED_END, content.related);
  return withBody.replace(/<p data-vocabulary-lead>[\s\S]*?<\/p>/, `<p data-vocabulary-lead>${content.lead}</p>`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const lang of ["it", "en"] as const) {
    const path = vocabularyPagePath(lang);
    writeFileSync(path, withVocabulary(readFileSync(path, "utf8"), await staticVocabulary(lang)));
    process.stdout.write(`${path.pathname}: voci scritte\n`);
  }
}
