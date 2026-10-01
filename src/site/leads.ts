// Le frasi d'apertura che stanno già nell'HTML. La risposta in cima a una pagina ("Nel 2023 in
// Italia le pensioni sono costate 331,9 mld €") arrivava con il JSON: sul telefono, secondi dopo
// il titolo, e quando arrivava allungava il paragrafo e spingeva giù tutta la pagina. Ora la
// scrive scripts/build-leads.ts dentro l'elemento con data-lead, dopo ogni npm run sync, e
// test/leads.test.ts fallisce se l'HTML non dice più quello che dice lo snapshot. Nel browser la
// pagina la riscrive uguale appena i dati arrivano.
//
// Foglia senza DOM e senza stato: la caricano il browser, lo script di Node e i test. Per questo
// la lingua non la legge da <html lang> come app/i18n.ts, ma la riceve: t e locale sono
// parametri, come nei moduli di europa, regioni e come-va.
import { numberFormat, type NumberFormat } from "./text.ts";
import type { DebtSnapshot, PensionsSnapshot, Translate, WealthCoverage, WealthSnapshot } from "./types.ts";

// Il t`…` del sito sopra una tabella di traduzioni: la chiave è il testo italiano con {0}, {1}
// al posto dei valori, e in inglese i valori si rimettono anche in un ordine diverso. In
// italiano la tabella è vuota e ogni chiave resta com'è. app/i18n.ts costruisce il suo t da qui.
export function translator(table: Readonly<Record<string, string>>): Translate {
  return (strings, ...values) => {
    const key = strings.reduce((text, part, index) => text + (index ? `{${index - 1}}` : "") + part, "");
    const template = table[key] ?? key;
    return template.replace(/\{(\d+)\}/g, (_: string, index: string) => {
      const value: unknown = values[Number(index)] ?? "";
      return String(value);
    });
  };
}

export interface MoneyFormatters {
  // Una cifra decimale sempre: "331,9 mld €".
  readonly decimal: NumberFormat;
  // Numeri interi, con il separatore delle migliaia.
  readonly integer: NumberFormat;
}

export function moneyFormatters(locale: string): MoneyFormatters {
  return { decimal: numberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), integer: numberFormat(locale) };
}

// Un importo in miliardi, milioni o euro, con la sua unità attaccata da uno spazio indivisibile.
// È il corpo di formatCompactMoney (app/format.ts), che lo chiama con i formattatori della pagina:
// la frase scritta nell'HTML e quella riscritta nel browser escono dalla stessa funzione.
export function compactMoney(t: Translate, formatters: MoneyFormatters, value: number | null | undefined, signed = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return t`n.d.`;
  const sign = signed && value > 0 ? "+" : "";
  if (Math.abs(value) >= 1_000_000_000) return t`${sign}${formatters.decimal.format(value / 1_000_000_000)}\u00a0mld\u00a0€`;
  if (Math.abs(value) >= 1_000_000) return t`${sign}${formatters.decimal.format(value / 1_000_000)}\u00a0mln\u00a0€`;
  return t`${sign}${formatters.integer.format(Math.round(value))}\u00a0€`;
}

// pensions.json omette la colonna dell'anno quando Eurostat non pubblica il valore: i tipi la
// dichiarano sempre presente, quindi qui la si rilegge come opzionale (come in app/pensions.ts).
function published(value: number | null | undefined): number | null {
  return value ?? null;
}

// /pensioni: l'ultimo anno della spesa ESSPROS, come Eurostat la pubblica. Non segue «Rivalutato a
// oggi», che vale per le schede: una frase che cambiasse cifra senza dirlo sarebbe un numero
// rivalutato spacciato per pubblicato. null se lo snapshot non ha nessun anno con il totale.
export function pensionsLead(t: Translate, formatters: MoneyFormatters, data: PensionsSnapshot): string | null {
  const latest = data.expenditure.filter(row => published(row.total) !== null).at(-1);
  if (latest === undefined) return null;
  return t`Nel ${latest.year} in Italia le pensioni sono costate ${compactMoney(t, formatters, latest.total)}.`;
}

// La lingua della pagina, passata invece di letta da <html lang>: questa foglia la carica anche Node.
export type LeadLanguage = "it" | "en";

// L'articolo davanti a un numero segue la pronuncia, non la cifra: "l'11,1%", "il 3%", "lo 0,9%".
// Con la virgola conta la parte intera ("undici virgola uno"). Si inserisce dentro il t`…` come
// segnaposto: in inglese la traduzione lo lascia cadere, e qui resta vuoto. È il corpo di
// numberArticle (app/format.ts), che lo chiama con la lingua della pagina.
export function numberArticleFor(lang: LeadLanguage, value: number | null | undefined): string {
  if (lang !== "it" || typeof value !== "number" || !Number.isFinite(value)) return "";
  const whole = Math.floor(Math.abs(value));
  if (whole === 0) return "lo ";
  const vowelSound =
    whole === 1 ||
    whole === 8 ||
    whole === 11 ||
    (whole >= 80 && whole <= 89) ||
    (whole >= 800 && whole <= 899) ||
    (whole >= 8000 && whole <= 8999) ||
    (whole >= 11000 && whole <= 11999);
  return vowelSound ? "l’" : "il ";
}

// /debito-pubblico: l'ultimo anno con lo stock sia in euro sia in quota del PIL, come Eurostat lo
// pubblica. Come su /pensioni non segue «Rivalutato a oggi», che vale per le schede. null se
// nessun anno ha le due misure.
export function debtLead(t: Translate, formatters: MoneyFormatters, lang: LeadLanguage, data: DebtSnapshot): string | null {
  const row = [...data.stock].reverse().find(item => Number.isFinite(item.euro) && Number.isFinite(item.gdpShare));
  if (row === undefined) return null;
  return t`A fine ${row.year} il debito pubblico italiano vale ${compactMoney(t, formatters, row.euro)}, ${numberArticleFor(lang, row.gdpShare)}${formatters.decimal.format(row.gdpShare)}% del PIL.`;
}

// Il trimestre di un anno della serie della ricchezza quando non è il quarto: per ogni anno la fonte
// dà l'ultimo trimestre pubblicato, e l'anno più recente può fermarsi prima. "Nel 2026" per un
// trimestre solo direbbe un anno intero. Null per gli anni completi: il quarto trimestre chiude
// l'anno, e lì la frase dice «a fine anno».
export function wealthPartialQuarter(t: Translate, coverage: WealthCoverage, year: number): string | null {
  if (year !== coverage.latestYear || coverage.latestQuarter === null) return null;
  const words: Readonly<Record<number, string>> = { 1: t`primo`, 2: t`secondo`, 3: t`terzo` };
  return words[coverage.latestQuarter] ?? null;
}

// /ricchezza: la famiglia di mezzo (il patrimonio mediano) nell'ultimo periodo pubblicato dalla
// Banca d'Italia, come pubblicato. null se l'ultimo anno non ha la mediana: allora la pagina dice
// che manca (app/wealth.ts), e lo script si ferma invece di scrivere un numero vecchio.
export function wealthLead(t: Translate, formatters: MoneyFormatters, data: WealthSnapshot): string | null {
  const latest = data.series.at(-1);
  const medianWealth = latest?.medianWealth ?? null;
  if (latest === undefined || medianWealth === null) return null;
  const quarter = wealthPartialQuarter(t, data.coverage, latest.year);
  const median = compactMoney(t, formatters, medianWealth);
  return quarter === null
    ? t`A fine ${latest.year} la famiglia italiana di mezzo possiede ${median} fra casa, conti e titoli, tolti i debiti.`
    : t`Nel ${quarter} trimestre ${latest.year} la famiglia italiana di mezzo possiede ${median} fra casa, conti e titoli, tolti i debiti.`;
}
