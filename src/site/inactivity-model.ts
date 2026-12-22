// La quinta domanda di /lavoro, «Perché le persone inattive non lavorano?», e la riga sul tasso di
// disoccupazione nei dettagli della quarta, da inactivity.json: i motivi che le persone inattive da 15 a 64 anni
// dichiarano all'ISTAT e il tasso pubblicato da Eurostat. Li scrive nell'HTML scripts/build-leads.ts: il
// browser non scarica lo snapshot. Foglia senza DOM.
//
// I motivi sono conteggi in migliaia, grezzi (non destagionalizzati); le quote su 100 inattivi sono
// divisioni del portale. Sono motivi dichiarati, non cause ricavate dal portale.

import { comeVaWords, quarterMonths, quarterPeriod } from "./come-va-model.ts";
import { latestCommon } from "./labour-model.ts";
import { rankBars, rankBarWidths } from "./rank-bars.ts";
import { numberFormat } from "./text.ts";
import { INACTIVITY_REASONS, type ComeVaLabour, type InactivityReason, type InactivitySnapshot, type Translate } from "./types.ts";
import { assertNever } from "./errors.ts";

export interface ReasonShare {
  readonly reason: InactivityReason;
  // Su 100 persone inattive, su 100 donne inattive, su 100 uomini inattivi.
  readonly all: number;
  readonly women: number;
  readonly men: number;
}

export interface InactivityFigures {
  readonly quarter: string;
  // Dal motivo più frequente; «altri motivi» sta in fondo, perché è un insieme.
  readonly reasons: readonly ReasonShare[];
  // Quante donne ogni 100 persone inattive per motivi familiari.
  readonly womenInFamily: number;
  // null se Eurostat non ha il tasso proprio nel trimestre della pagina.
  readonly unemployment: number | null;
}

// Il trimestre è quello delle altre domande della pagina, o l'ultimo prima che l'ISTAT ha pubblicato.
export function inactivityFigures(labour: ComeVaLabour, data: InactivitySnapshot): InactivityFigures | null {
  const pageQuarter = labour.quarters[latestCommon(labour)];
  if (pageQuarter === undefined) return null;
  const row = [...data.quarters].reverse().find(item => item.quarter <= pageQuarter);
  if (row === undefined) return null;
  const sum = (counts: Readonly<Record<InactivityReason, number>>): number => INACTIVITY_REASONS.reduce((total, reason) => total + counts[reason], 0);
  const women = sum(row.women);
  const men = sum(row.men);
  const family = row.women.family + row.men.family;
  if (!(women > 0) || !(men > 0) || !(family > 0)) return null;
  const reasons = INACTIVITY_REASONS.map((reason): ReasonShare => ({
    reason,
    all: ((row.women[reason] + row.men[reason]) / (women + men)) * 100,
    women: (row.women[reason] / women) * 100,
    men: (row.men[reason] / men) * 100
  })).sort((a, b) => Number(a.reason === "other") - Number(b.reason === "other") || b.all - a.all);
  return { quarter: row.quarter, reasons, womenInFamily: (row.women.family / family) * 100, unemployment: data.unemployment[pageQuarter] ?? null };
}

function reasonName(t: Translate, reason: InactivityReason): string {
  switch (reason) {
    case "study":
      return t`Studio o formazione`;
    case "family":
      return t`Motivi familiari`;
    case "retired":
      return t`Non interessati o in pensione`;
    case "waiting":
      return t`Aspettano risposte di lavoro`;
    case "discouraged":
      return t`Pensano di non trovare lavoro`;
    case "other":
      return t`Altri motivi`;
    default:
      return assertNever(reason, "motivo di inattività");
  }
}

export function inactivityTexts(t: Translate, locale: string, labour: ComeVaLabour, data: InactivitySnapshot): Readonly<Record<string, string>> | null {
  const figures = inactivityFigures(labour, data);
  const top = figures?.reasons[0];
  if (figures === null || top === undefined) return null;
  const words = comeVaWords(t, locale);
  const quarter = quarterMonths(t, quarterPeriod(figures.quarter));
  const texts: Record<string, string> = {
    "labour-groups-rate-note":
      figures.unemployment === null
        ? t`Il tasso di disoccupazione è un altro numero: conta solo chi lavora o cerca lavoro.`
        : t`Il tasso di disoccupazione è invece ${words.thePercent(figures.unemployment)}: conta solo chi lavora o cerca lavoro, fra 15 e 74 anni.`,
    "labour-reason-label": t`Italia, ${quarter}: il motivo più frequente è «${reasonName(t, top.reason)}»`,
    "labour-reason-value": t`${words.one.format(top.all)} su 100 inattivi`,
    "labour-reason-note": t`Fra chi ha motivi familiari, ${numberFormat(locale, { maximumFractionDigits: 0 }).format(figures.womenInFamily)} su 100 sono donne.`,
    "labour-reason-table-caption": t`Su 100 persone inattive fra 15 e 64 anni, ${quarter}: il motivo dichiarato. Quote calcolate dal portale sui conteggi ISTAT.`
  };
  figures.reasons.forEach((item, index) => {
    const row = String(index + 1);
    texts[`labour-reason-name-${row}`] = reasonName(t, item.reason);
    texts[`labour-reason-value-${row}`] = words.one.format(item.all);
    texts[`labour-reason-women-${row}`] = words.one.format(item.women);
    texts[`labour-reason-men-${row}`] = words.one.format(item.men);
  });
  return texts;
}

export function inactivityWidths(labour: ComeVaLabour, data: InactivitySnapshot): Readonly<Record<string, string>> | null {
  const figures = inactivityFigures(labour, data);
  const bars = figures === null ? null : rankBars(figures.reasons.map(item => item.all));
  if (bars === null) return null;
  // Tutti i valori sono positivi: la linea dello zero non si disegna, e la sua larghezza non serve.
  return Object.fromEntries(Object.entries(rankBarWidths("labour-reason", bars)).filter(([name]) => name !== "labour-reason-zero"));
}
