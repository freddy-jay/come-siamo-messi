// Scrive la striscia «Il bilancio in 4 domande» nelle pagine di spese e debito e due rimandi
// compatti alle tappe successive nella home, in italiano e in inglese, fra i loro segnaposto.
//
// La striscia è testo del portale e non dipende da nessuno snapshot: scritta nell'HTML la trovano
// anche i crawler che non eseguono JavaScript (come il menu statico), e la pagina non si sposta
// quando il codice parte. Il testo resta scritto una volta sola, in src/site/budget-path.ts (passi
// e domande) e src/site/i18n/en.ts (inglese): test/budget-path.test.ts fallisce se la copia
// nell'HTML non è più quella.
//
//   node scripts/build-budget-path.ts
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  BUDGET_PATH_END,
  BUDGET_PATH_PAGES,
  BUDGET_PATH_START,
  BUDGET_CONTINUATION_END,
  HOME_BUDGET_STEPS,
  type BudgetPathLanguage,
  budgetPathHtml,
  budgetContinuationHtml,
  budgetContinuationStart
} from "../src/site/budget-path.ts";
import { EN } from "../src/site/i18n/en.ts";
import { translator } from "../src/site/leads.ts";
import { ScriptError } from "./errors.ts";

export function budgetPathPagePath(page: string, lang: BudgetPathLanguage): URL {
  return new URL(lang === "en" ? `../public/en/${page}.html` : `../public/${page}.html`, import.meta.url);
}

// L'HTML con la striscia aggiornata fra i due segnaposto.
export function withBudgetPath(html: string, strip: string): string {
  const from = html.indexOf(BUDGET_PATH_START);
  const to = html.indexOf(BUDGET_PATH_END);
  if (from < 0 || to < from) throw new ScriptError(`segnaposto ${BUDGET_PATH_START} mancante nella pagina`);
  return `${html.slice(0, from + BUDGET_PATH_START.length)}${strip}${html.slice(to)}`;
}

export function staticBudgetPath(lang: BudgetPathLanguage, current: (typeof BUDGET_PATH_PAGES)[number]["current"]): string {
  return budgetPathHtml(translator(lang === "en" ? EN : {}), lang, current);
}

export function withBudgetContinuations(html: string, lang: BudgetPathLanguage): string {
  let updated = html;
  const t = translator(lang === "en" ? EN : {});
  for (const current of HOME_BUDGET_STEPS) {
    const start = budgetContinuationStart(current);
    const from = updated.indexOf(start);
    const to = updated.indexOf(BUDGET_CONTINUATION_END, from);
    if (from < 0 || to < from) throw new ScriptError(`segnaposto ${start} mancante nella home`);
    updated = `${updated.slice(0, from + start.length)}${budgetContinuationHtml(t, lang, current)}${updated.slice(to)}`;
  }
  return updated;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const { page, current } of BUDGET_PATH_PAGES) {
    for (const lang of ["it", "en"] as const) {
      const path = budgetPathPagePath(page, lang);
      writeFileSync(path, withBudgetPath(readFileSync(path, "utf8"), staticBudgetPath(lang, current)));
      process.stdout.write(`${path.pathname}: percorso scritto\n`);
    }
  }
  for (const lang of ["it", "en"] as const) {
    const path = budgetPathPagePath("index", lang);
    writeFileSync(path, withBudgetContinuations(readFileSync(path, "utf8"), lang));
    process.stdout.write(`${path.pathname}: rimandi del percorso scritti\n`);
  }
}
