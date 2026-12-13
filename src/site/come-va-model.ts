// Le parole e i periodi che /crescita, /lavoro e /pressione-fiscale condividono (src/site/growth-model.ts,
// src/site/labour-model.ts, src/site/tax-burden-model.ts): i trimestri della serie e il modo di scrivere
// i numeri, con l'articolo che segue la pronuncia. Il nome viene da come-va.json, lo snapshot Eurostat
// che le tre pagine leggono. Niente DOM e niente stato: lo usano il browser, scripts/build-leads.ts e i
// test.
import { must } from "./errors.ts";
import { numberFormat, type NumberFormat } from "./text.ts";
import type { Translate } from "./types.ts";

// Un trimestre o un anno della serie, con gli estremi in millisecondi: start e end delimitano
// il periodo, mid è il punto in cui la serie lo disegna.
export interface Period {
  readonly key: string;
  readonly year: number;
  readonly quarter: number | null;
  readonly start: number;
  readonly end: number;
  readonly mid: number;
}

export const DAY = 864e5;
export const date = (text: string): number => Date.parse(`${text}T00:00:00Z`);

// --- i periodi (puri, testati) ------------------------------------------------------------------
export function quarterPeriod(quarter: string): Period {
  const [year, n] = quarter.split("-Q").map(Number);
  const start = must(year, `anno del trimestre ${quarter}`);
  const index = must(n, `numero del trimestre ${quarter}`);
  const month = (index - 1) * 3;
  return {
    key: quarter,
    year: start,
    quarter: index,
    start: Date.UTC(start, month, 1),
    end: Date.UTC(start, month + 3, 1),
    mid: Date.UTC(start, month + 1, 15)
  };
}

// --- le parole dei numeri ----------------------------------------------------------------------
// I formattatori e le frasi brevi delle tre pagine, con la lingua passata da chi chiama.
export interface ComeVaWords {
  readonly one: NumberFormat;
  readonly tick: NumberFormat;
  readonly sign: (value: number) => string;
  readonly percent: (value: number) => string;
  readonly percentDelta: (value: number) => string;
  readonly periodLabel: (period: Period) => string;
  readonly ofArticle: (value: number) => string;
  readonly fromPercent: (value: number) => string;
  readonly toPercent: (value: number) => string;
  // «il 63,2%», «l’8,0%», «lo 0,5%»: l'articolo davanti a una percentuale, vuoto in inglese.
  readonly thePercent: (value: number) => string;
}

export function comeVaWords(t: Translate, locale: string): ComeVaWords {
  const number = (digits: number): NumberFormat => numberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const one = number(1),
    // Le tacche: interi quando lo sono, un decimale quando serve ("97,5", mai "97.5").
    tick = numberFormat(locale, { maximumFractionDigits: 1 });
  const sign = (value: number): string => (value > 0 ? "+" : value < 0 ? "−" : "±");
  const percent = (value: number): string => `${one.format(value)}%`;
  const periodLabel = (period: Period): string => (period.quarter ? t`T${period.quarter} ${period.year}` : String(period.year));
  // L'articolo segue la pronuncia del numero: «dallo 0,9%», «dall’8%», «dal 41,7%», e così «al» e
  // «del». In inglese resta il numero e la preposizione sta nella traduzione.
  // Si guarda il numero come verrà scritto, a un decimale: 0,96 si legge «1,0» e vuole «dall’1,0%»,
  // non «dallo».
  const elided = (value: number): "o" | "elided" | "plain" => {
    const n = Math.floor(Math.round(Math.abs(value) * 10) / 10);
    if (n === 0) return "o";
    return n === 1 || n === 8 || n === 11 || (n >= 80 && n <= 89) || (n >= 800 && n <= 899) ? "elided" : "plain";
  };
  const articled = (value: number, forms: readonly [string, string, string]): string => {
    if (!locale.startsWith("it")) return percent(value);
    const kind = elided(value);
    return `${kind === "o" ? forms[0] : kind === "elided" ? forms[1] : forms[2]}${percent(value)}`;
  };
  return {
    one,
    tick,
    sign,
    percent,
    percentDelta: value => `${sign(value)}${one.format(Math.abs(value))}%`,
    periodLabel,
    ofArticle: value => {
      if (!locale.startsWith("it")) return "";
      const kind = elided(value);
      return kind === "o" ? "dello " : kind === "elided" ? "dell’" : "del ";
    },
    fromPercent: value => articled(value, ["dallo ", "dall’", "dal "]),
    toPercent: value => articled(value, ["allo ", "all’", "al "]),
    thePercent: value => articled(value, ["lo ", "l’", "il "])
  };
}

// Il trimestre per esteso, nella frase d'apertura: «primo trimestre 2000» (/crescita, /lavoro).
export function quarterName(t: Translate, period: Period): string {
  switch (period.quarter) {
    case 1:
      return t`primo trimestre ${period.year}`;
    case 2:
      return t`secondo trimestre ${period.year}`;
    case 3:
      return t`terzo trimestre ${period.year}`;
    case 4:
      return t`quarto trimestre ${period.year}`;
    case null:
    default:
      return String(period.year);
  }
}

// Il trimestre detto con i suoi mesi, per chi non conta in trimestri: «aprile-giugno 2026» (/lavoro).
export function quarterMonths(t: Translate, period: Period): string {
  switch (period.quarter) {
    case 1:
      return t`gennaio-marzo ${period.year}`;
    case 2:
      return t`aprile-giugno ${period.year}`;
    case 3:
      return t`luglio-settembre ${period.year}`;
    case 4:
      return t`ottobre-dicembre ${period.year}`;
    case null:
    default:
      return String(period.year);
  }
}
