// Scrive le voci del vocabolario dentro public/vocabolario.html e public/en/vocabolario.html, con
// quello che nell'apertura A2 viene dal registro: la frase con i conteggi, l'indice delle parole e
// la definizione della prima domanda. Il resto dell'apertura e delle tre domande è HTML statico,
// tranne i numeri della seconda domanda (riscosso ogni 100 euro accertati), che scrive
// scripts/build-leads.ts da execution.json.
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
export const INDEX_START = "<!-- indice:inizio (scritto da scripts/build-vocabulary.ts) -->";
export const INDEX_END = "<!-- indice:fine -->";
// La parola della prima domanda (consegna «Vocabolario»: #meaning → accertato).
export const FEATURED_WORD = "accertato";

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
export interface NavPage {
  readonly href: string;
  readonly group: string;
  readonly label: string;
  readonly question: string;
}

function translateKey(lang: VocabularyLanguage, key: string): string {
  return lang === "en" ? (EN[key] ?? key) : key;
}

export function navPages(lang: VocabularyLanguage): NavPage[] {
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
export function canonicalHref(lang: VocabularyLanguage): (path: string) => string {
  if (lang === "it") return path => path;
  return path => (path.startsWith("/#") ? `/en${path.slice(1)}` : `/en${path}`);
}

export interface StaticVocabulary {
  readonly count: string;
  readonly index: string;
  readonly definition: string;
  readonly body: string;
  readonly related: string;
}

export async function staticVocabulary(lang: VocabularyLanguage): Promise<StaticVocabulary> {
  // vocabolario.ts usa numberArticle e localHref, che all'import leggono <html lang>: qui basta
  // un document finto, perché le voci non li usano (servono solo agli esempi, nel browser).
  if (!("document" in globalThis)) {
    Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "it" } }, configurable: true, writable: true, enumerable: true });
  }
  const { glossaryDefinition, glossaryEntries, vocabularyCount, vocabularyIndex, vocabularyMarkup } = await import("../src/site/vocabolario.ts");
  const t = translator(lang);
  const locale = lang === "en" ? "en-GB" : "it-IT";
  return {
    count: vocabularyCount(t, glossaryEntries(t, locale)),
    index: vocabularyIndex(t, locale),
    definition: glossaryDefinition(t, locale, FEATURED_WORD),
    body: vocabularyMarkup({ t, locale, pages: navPages(lang), href: canonicalHref(lang) }),
    related: relatedQuestions(lang, canonicalHref(lang))
  };
}

export function vocabularyPagePath(lang: VocabularyLanguage): URL {
  return new URL(lang === "en" ? "../public/en/vocabolario.html" : "../public/vocabolario.html", import.meta.url);
}

// Il contenuto dell'elemento che porta l'attributo (<p data-vocabulary-count>, <small
// data-vocabulary-definition="accertato">), sostituito: l'elemento deve esserci una volta sola.
function inside(html: string, attribute: string, content: string): string {
  const pattern = new RegExp(`(<(\\w+)[^>]*\\s${attribute}[^>]*>)[\\s\\S]*?(</\\2>)`, "g");
  const found = html.match(pattern)?.length ?? 0;
  if (found !== 1) throw new ScriptError(`${attribute}: ${found} elementi nella pagina, ne serve uno`);
  return html.replace(pattern, (_: string, open: string, _tag: string, close: string) => `${open}${content}${close}`);
}

// L'HTML con le voci, l'indice, le altre domande, la frase con i conteggi e la definizione della prima
// domanda aggiornati: fra i segnaposto e dentro gli elementi marcati.
function between(html: string, start: string, end: string, content: string): string {
  const from = html.indexOf(start);
  const to = html.indexOf(end);
  if (from < 0 || to < from) throw new ScriptError(`segnaposto ${start} mancante nella pagina`);
  return `${html.slice(0, from + start.length)}${content}${html.slice(to)}`;
}

export function withVocabulary(html: string, content: StaticVocabulary): string {
  const withBody = between(between(html, VOCABULARY_START, VOCABULARY_END, content.body), RELATED_START, RELATED_END, content.related);
  const withIndex = between(withBody, INDEX_START, INDEX_END, content.index);
  return inside(inside(withIndex, "data-vocabulary-count", content.count), `data-vocabulary-definition="${FEATURED_WORD}"`, content.definition);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const lang of ["it", "en"] as const) {
    const path = vocabularyPagePath(lang);
    writeFileSync(path, withVocabulary(readFileSync(path, "utf8"), await staticVocabulary(lang)));
    process.stdout.write(`${path.pathname}: voci scritte\n`);
  }
}
