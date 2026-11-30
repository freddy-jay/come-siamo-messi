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
import { benefitCardsMarkup } from "../src/site/agevolazioni-model.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { isBenefitsSnapshot, type BenefitsSnapshot } from "../src/site/types.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

export const CARDS_START = "<!-- schede:inizio (scritto da scripts/build-agevolazioni.ts) -->";
export const CARDS_END = "<!-- schede:fine -->";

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

export function withBenefitCards(html: string, cards: string): string {
  const from = html.indexOf(CARDS_START);
  const to = html.indexOf(CARDS_END);
  if (from < 0 || to < from) throw new ScriptError(`segnaposto ${CARDS_START} mancante nella pagina`);
  return `${html.slice(0, from + CARDS_START.length)}${cards}${html.slice(to)}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = readBenefitsSnapshot();
  for (const lang of ["it", "en"] as const) {
    const path = benefitsPagePath(lang);
    writeFileSync(path, withBenefitCards(readFileSync(path, "utf8"), benefitCards(lang, data)));
    process.stdout.write(`${path.pathname}: schede scritte\n`);
  }
}
