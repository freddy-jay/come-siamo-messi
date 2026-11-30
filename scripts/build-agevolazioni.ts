// Scrive le schede delle agevolazioni dentro public/agevolazioni.html e public/en/agevolazioni.html, fra i
// due segnaposto, da public/data/agevolazioni.json con le funzioni di src/site/agevolazioni-model.ts.
//
// Le schede (chi può averla, quanto vale, come si chiede, le fonti) sono la parte che il lettore deve
// trovare anche senza JavaScript e che un motore di ricerca deve poter leggere: per questo stanno
// nell'HTML, come le voci del vocabolario. Si esegue con npm run build:leads, dopo ogni
// npm run sync:agevolazioni; test/agevolazioni.test.ts fallisce se le schede nell'HTML non sono più
// quelle dello snapshot.
//
//   node scripts/build-agevolazioni.ts
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { benefitCardsMarkup, benefitsStructuredData } from "../src/site/agevolazioni-model.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { isBenefitsSnapshot, type BenefitsSnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

export const CARDS_START = "<!-- schede:inizio (scritto da scripts/build-agevolazioni.ts) -->";
export const CARDS_END = "<!-- schede:fine -->";
export const DATA_START = "<!-- dati-strutturati:inizio (scritto da scripts/build-agevolazioni.ts) -->";
export const DATA_END = "<!-- dati-strutturati:fine -->";

export type BenefitsPageLanguage = "it" | "en";

export function benefitsPagePath(lang: BenefitsPageLanguage): URL {
  return new URL(lang === "en" ? "../public/en/agevolazioni.html" : "../public/agevolazioni.html", import.meta.url);
}

export function readBenefitsSnapshot(): BenefitsSnapshot {
  const path = new URL("../public/data/agevolazioni.json", import.meta.url);
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isBenefitsSnapshot(parsed)) throw new SnapshotShapeError(path.pathname, "agevolazioni.json fuori forma");
  return parsed;
}

export function benefitCards(lang: BenefitsPageLanguage, data: BenefitsSnapshot): string {
  return lang === "en" ? benefitCardsMarkup(translator(EN), "en-GB", data) : benefitCardsMarkup(translator({}), "it-IT", data);
}

function between(html: string, start: string, end: string, content: string): string {
  const from = html.indexOf(start);
  const to = html.indexOf(end);
  if (from < 0 || to < from) throw new ScriptError(`segnaposto ${start} mancante nella pagina`);
  return `${html.slice(0, from + start.length)}${content}${html.slice(to)}`;
}

function headValue(html: string, pattern: RegExp, what: string): string {
  const value = pattern.exec(html)?.[1];
  if (value === undefined) throw new ScriptError(`${what} mancante nella testata di /agevolazioni`);
  return value.replaceAll("&amp;", "&");
}

// Il blocco JSON-LD prende canonical, titolo e descrizione dalla testata stessa: una sola fonte, e i
// dati strutturati non possono dire una cosa diversa dalla pagina.
export function benefitStructuredData(lang: BenefitsPageLanguage, html: string, data: BenefitsSnapshot): string {
  const canonical = headValue(html, /<link rel="canonical" href="([^"]+)">/, "canonical");
  const title = headValue(html, /<title>([^<]+)<\/title>/, "title");
  const description = headValue(html, /<meta name="description" content="([^"]+)">/, "description");
  const json = benefitsStructuredData(lang === "en" ? "en-GB" : "it-IT", data, canonical, title, description);
  return `<script type="application/ld+json">${json}</script>`;
}

export function withBenefitCards(html: string, cards: string): string {
  return between(html, CARDS_START, CARDS_END, cards);
}

export function withBenefitPage(lang: BenefitsPageLanguage, html: string, data: BenefitsSnapshot): string {
  return between(withBenefitCards(html, benefitCards(lang, data)), DATA_START, DATA_END, benefitStructuredData(lang, html, data));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = readBenefitsSnapshot();
  for (const lang of ["it", "en"] as const) {
    const path = benefitsPagePath(lang);
    writeFileSync(path, withBenefitPage(lang, readFileSync(path, "utf8"), data));
    process.stdout.write(`${path.pathname}: schede scritte\n`);
  }
}
