// Scrive le frasi d'apertura nell'HTML delle pagine, in italiano e in inglese, dagli snapshot in
// public/data/. Una pagina che le aspettava dal JavaScript arrivava con il titolo e un buco al
// posto della risposta, e quando il JSON arrivava il paragrafo si allungava e la pagina saltava.
//
// La frase la calcola la stessa funzione che usa il browser (src/site/leads.ts), con il t`…` del
// sito sopra la tabella di src/site/i18n/en.ts: qui la si scrive dentro l'elemento che porta
// data-lead="<nome>", e il browser poi la riscrive uguale. Si esegue dopo ogni sincronizzazione
// (npm run sync e npm run sync:pensions lo fanno da sé) e l'HTML aggiornato si committa;
// test/leads.test.ts fallisce se una pagina non dice più quello che dice lo snapshot.
//
//   node scripts/build-leads.ts
//
// Per aggiungere una pagina: una funzione pura in src/site/leads.ts che riceve t, i formattatori
// e lo snapshot; una voce in LEADS qui sotto; data-lead="<nome>" sull'elemento, nella pagina
// italiana e in quella inglese.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { EN } from "../src/site/i18n/en.ts";
import {
  catalogCounts,
  catalogLead,
  executionLead,
  incomeLead,
  incomeLeadDetail,
  moneyFormatters,
  pensionsLead,
  taxesLead,
  translator
} from "../src/site/leads.ts";
import { escapeHtml } from "../src/site/text.ts";
import { type SnapshotGuard, type Translate, isCatalogIndexSnapshot, isExecutionSnapshot, isIncomeSnapshot, isPensionsSnapshot } from "../src/site/types.ts";
import { pageLanguage, sitePages, type PageLanguage } from "./build-preloads.ts";
import { ScriptError, SnapshotShapeError } from "./errors.ts";

const PUBLIC = new URL("../public/", import.meta.url);

function snapshot<T>(file: string, guard: SnapshotGuard<T>): T {
  const path = new URL(`data/${file}`, PUBLIC);
  const payload: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!guard(payload)) throw new SnapshotShapeError(path.pathname, `snapshot ${file} fuori forma`);
  return payload;
}

interface LeadContext {
  readonly t: Translate;
  readonly locale: string;
}

// Le frasi, una per nome. Ognuna legge il suo snapshot e restituisce il testo semplice (null se
// lo snapshot non basta: lo script si ferma invece di lasciare la pagina senza risposta).
export const LEADS: Readonly<Record<string, (context: LeadContext) => string | null>> = {
  pensions: ({ t, locale }) => pensionsLead(t, moneyFormatters(locale), snapshot("pensions.json", isPensionsSnapshot)),
  execution: ({ t, locale }) => executionLead(t, moneyFormatters(locale), snapshot("execution.json", isExecutionSnapshot)),
  // Non legge uno snapshot: la stima dipende solo dagli scaglioni e dal reddito di partenza.
  taxes: ({ t, locale }) => taxesLead(t, locale),
  catalog: ({ t, locale }) => catalogLead(t, locale.slice(0, 2), snapshot("catalog-families.json", isCatalogIndexSnapshot)),
  "catalog-datasets": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).datasets,
  "catalog-families": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).families,
  "catalog-themes": ({ locale }) => catalogCounts(moneyFormatters(locale), snapshot("catalog-families.json", isCatalogIndexSnapshot)).themes,
  income: ({ t, locale }) => incomeLead(t, locale, snapshot("income.json", isIncomeSnapshot)),
  "income-detail": ({ t }) => incomeLeadDetail(t, snapshot("income.json", isIncomeSnapshot))
};

export function leadContext(lang: PageLanguage): LeadContext {
  return lang === "en" ? { t: translator(EN), locale: "en-GB" } : { t: translator({}), locale: "it-IT" };
}

// L'HTML con ogni data-lead riempito. L'elemento contiene solo testo, quindi il contenuto va
// fino al primo tag di chiusura dello stesso nome.
export function withLeads(html: string, lang: PageLanguage): string {
  const context = leadContext(lang);
  return html.replace(
    /(<(\w+)\b[^>]*\sdata-lead="([\w-]+)"[^>]*>)([\s\S]*?)(<\/\2>)/g,
    (_match, open: string, _tag: string, name: string, _old: string, close: string) => {
      const lead = LEADS[name];
      if (lead === undefined) throw new ScriptError(`data-lead="${name}" senza voce in LEADS (scripts/build-leads.ts)`);
      const text = lead(context);
      if (text === null) throw new ScriptError(`la frase "${name}" non si può scrivere: lo snapshot non basta`);
      return `${open}${escapeHtml(text)}${close}`;
    }
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const page of sitePages()) {
    const url = new URL(page, PUBLIC);
    const html = readFileSync(url, "utf8");
    if (!html.includes("data-lead=")) continue;
    const next = withLeads(html, pageLanguage(page));
    if (next !== html) writeFileSync(url, next);
    process.stdout.write(`${page}: ${next === html ? "frase già aggiornata" : "frase scritta"}\n`);
  }
}
