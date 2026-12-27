// Scrive in /italia-in-numeri, /crescita, /risparmio-e-debito e /tobin-tax, in italiano e in inglese, i disegni nel tempo: il debito anno per anno, la
// crescita dal 2000, gli stipendi, il risparmio e i titoli di Stato delle famiglie, gli interessi, con le funzioni di src/site/italy-model.ts e wages-model.ts. Gira con npm run build:leads.
//
//   node scripts/build-italy.ts [--check]

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { debtLines, growthLines, householdBondColumns, householdBudgetColumns, italyEuLines, type ItalyData } from "../src/site/italy-model.ts";
import { transactionTaxColumns, transactionTaxLines, transactionTaxRows } from "../src/site/transaction-tax-model.ts";
import { wageLines } from "../src/site/wages-model.ts";
import { italyData, leadContext, transactionTaxData } from "./build-leads.ts";
import type { PageLanguage } from "./build-preloads.ts";
import { ScriptError } from "./errors.ts";

const PUBLIC = new URL("../public/", import.meta.url);
export const ITALY_PAGES = [
  "italia-in-numeri.html",
  "en/italia-in-numeri.html",
  "crescita.html",
  "en/crescita.html",
  "risparmio-e-debito.html",
  "en/risparmio-e-debito.html",
  "tobin-tax.html",
  "en/tobin-tax.html"
] as const;

export function withItaly(html: string, lang: PageLanguage, data: ItalyData): string {
  const { t, locale } = leadContext(lang);
  // /crescita ha solo le due linee della crescita, le stesse di /italia-in-numeri, con il nome del tratto.
  const all = { debito: debtLines(t, locale, data.debt), crescita: growthLines(t, locale, data.comeVa), stipendi: wageLines(t, locale, data.wages) };
  const blocks = html.includes("numeri:debito:inizio")
    ? all
    : html.includes("numeri:risparmio:inizio")
      ? {
          risparmio: italyEuLines(t, locale, data.savings.householdRate),
          bilancio: householdBudgetColumns(locale, data.savings),
          titoli: householdBondColumns(locale, data.savings),
          interessi: italyEuLines(t, locale, data.savings.interest)
        }
      : html.includes("numeri:incasso:inizio")
        ? {
            incasso: transactionTaxColumns(locale, transactionTaxData()),
            mesi: transactionTaxLines(locale, transactionTaxData()),
            ...transactionTaxRows(locale, transactionTaxData())
          }
        : { crescita: growthLines(t, locale, data.comeVa, true) };
  return Object.entries(blocks).reduce((page, [name, content]) => {
    const pattern = new RegExp(`(<!-- numeri:${name}:inizio[^>]*-->)[\\s\\S]*?(<!-- numeri:${name}:fine -->)`);
    if (!pattern.test(page)) throw new ScriptError(`manca il segnaposto numeri:${name} nella pagina`);
    return page.replace(pattern, (_match, open: string, close: string) => `${open}${content}${close}`);
  }, html);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes("--check");
  const data = italyData();
  let stale = 0;
  for (const page of ITALY_PAGES) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    const next = withItaly(html, page.startsWith("en/") ? "en" : "it", data);
    if (next === html) continue;
    stale += 1;
    if (check) console.log(`${page}: disegni da aggiornare`);
    else writeFileSync(url, next);
  }
  if (check && stale > 0) process.exitCode = 1;
  else if (!check) console.log(`L'Italia in numeri: ${String(stale)} pagine riscritte`);
}
