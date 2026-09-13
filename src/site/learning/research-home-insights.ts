import type { CivicEvidenceSnapshot, PublishedEvidenceSnapshot } from "../types.ts";
import type { CourseCopy, CourseId, LearningRow, LearningSource, LearningUnit } from "./types.ts";
import { must } from "../errors.ts";
import { civicCommonYears, civicObservation, civicSeries, civicSource } from "./civic-model.ts";
import { learningNumber, qualityNote } from "./model.ts";

export interface ResearchHomeStory {
  readonly id: CourseId;
  readonly context: string;
  readonly value: number | null;
  readonly unit: LearningUnit;
  readonly answer: string;
  readonly period: string;
  readonly chartLabel: string;
  readonly rows: readonly LearningRow[];
  readonly chartUnit: LearningUnit;
  readonly maximum: number;
  readonly prompt: string;
  readonly source: LearningSource;
}

export function pensionHomeStory(snapshot: PublishedEvidenceSnapshot, copy: CourseCopy): ResearchHomeStory {
  const { t } = copy;
  const rows = snapshot.pensions.spending;
  const first = must(rows[0], "first pension scenario point");
  const peak = rows.reduce((left, right) => (left.gdpShare >= right.gdpShare ? left : right));
  const end = must(rows.at(-1), "last pension scenario point");
  return {
    id: "pensioni",
    context: t`Uno scenario, due domande`,
    value: peak.gdpShare,
    unit: "percent",
    answer: t`Nello scenario RGS 2025 la spesa per pensioni arriva al ${learningNumber(peak.gdpShare, "percent", copy)} del PIL nel ${peak.year}. Questo non dice quanto prenderai tu.`,
    period: t`Scenario pubblicato nel 2025 · ${first.year}–${end.year}`,
    chartLabel: t`Spesa pensionistica in percentuale del PIL`,
    rows: [...new Map([first, peak, end].map(row => [row.year, row])).values()].map(row => ({ label: String(row.year), value: row.gdpShare })),
    chartUnit: "percent",
    maximum: Math.max(20, peak.gdpShare),
    prompt: t`La sostenibilità del sistema e l’importo della tua pensione sono due domande diverse.`,
    source: {
      label: snapshot.pensions.source.label,
      url: snapshot.pensions.source.url + "#page=40",
      snapshot: "/data/published-evidence.json",
      retrievedAt: snapshot.retrievedAt,
      note: t`Tre punti dello scenario nazionale base RGS, non una previsione personale. Massimo fra i punti quinquennali pubblicati. Quadro DPFP 2025: include la legge di bilancio 2025, esclude quella del 2026.`
    }
  };
}

export function wageHomeStory(snapshot: PublishedEvidenceSnapshot, copy: CourseCopy): ResearchHomeStory {
  const { t } = copy;
  const wages = snapshot.wages;
  return {
    id: "crescita",
    context: t`Il conto alla fine del mese`,
    value: -wages.realPayLossPercent,
    unit: "percent",
    answer: t`Alla fine del 2025 le retribuzioni contrattuali compravano l’${learningNumber(wages.realPayLossPercent, "percent", copy)} in meno rispetto al riferimento 2019 della fonte, anche dopo la ripresa recente.`,
    period: t`Riferimento 2019 / fine 2025`,
    chartLabel: t`Potere d’acquisto delle retribuzioni contrattuali`,
    rows: [
      { label: String(wages.baselineYear), value: 100 },
      { label: wages.period, value: 100 - wages.realPayLossPercent }
    ],
    chartUnit: "index",
    maximum: 100,
    prompt: t`Prezzi che crescono più piano non significano prezzi tornati indietro.`,
    source: {
      label: wages.source.label,
      url: wages.source.url + "#page=8",
      snapshot: "/data/published-evidence.json",
      retrievedAt: snapshot.retrievedAt,
      note: t`ISTAT, Rapporto annuale 2026, Sintesi, pagina 6. Indice del portale: riferimento 2019 = 100, con due soli punti. Retribuzioni contrattuali in termini reali, non lo stipendio netto di ogni lavoratore.`
    }
  };
}

export function europeHomeStory(snapshot: CivicEvidenceSnapshot, copy: CourseCopy): ResearchHomeStory {
  const { t } = copy;
  const series = civicSeries(snapshot, "employment");
  const year = civicCommonYears(series, ["IT", "EU27_2020"])[0];
  const italy = civicObservation(series, "IT", year ?? Number.NaN);
  const eu = civicObservation(series, "EU27_2020", year ?? Number.NaN);
  const gap = italy.value === null || eu.value === null ? null : italy.value - eu.value;
  return {
    id: "europa",
    context: t`Confrontare risultati concreti`,
    value: gap,
    unit: "points",
    answer:
      year === undefined
        ? t`Manca un anno comune per questo confronto.`
        : t`Nel ${year} lavora il ${learningNumber(italy.value, "percent", copy)} delle persone di 20–64 anni in Italia. Nell’UE il ${learningNumber(eu.value, "percent", copy)}. È un divario nell’occupazione, non un voto a tutto il paese.`,
    period: year === undefined ? t`Anno comune non disponibile` : String(year),
    chartLabel: t`Persone occupate su 100, fra 20 e 64 anni`,
    rows: [
      { label: t`Italia`, value: italy.value, quality: qualityNote([italy.flag], copy) },
      { label: t`Unione europea`, value: eu.value, quality: qualityNote([eu.flag], copy) }
    ],
    chartUnit: "percent",
    maximum: 100,
    prompt: t`Lavoro, accesso alle cure e risultati sanitari possono raccontare storie diverse.`,
    source: civicSource(snapshot, "employment", copy)
  };
}

export function debtHomeStory(snapshot: CivicEvidenceSnapshot, copy: CourseCopy): ResearchHomeStory {
  const { t } = copy;
  const series = civicSeries(snapshot, "interest");
  const years = civicCommonYears(series, ["IT"]).slice(0, 5).reverse();
  const year = years.at(-1);
  const current = civicObservation(series, "IT", year ?? Number.NaN);
  const value = current.value === null ? null : current.value / 1000;
  const rows = years.map(period => {
    const observation = civicObservation(series, "IT", period);
    return { label: String(period), value: observation.value === null ? null : observation.value / 1000, quality: qualityNote([observation.flag], copy) };
  });
  return {
    id: "debito-pubblico",
    context: t`Un costo anche senza emergenza`,
    value,
    unit: "billion",
    answer:
      year === undefined
        ? t`Il dato sugli interessi non è disponibile.`
        : t`Nel ${year} gli interessi delle amministrazioni pubbliche valgono ${learningNumber(value, "billion", copy)}. Sono un costo annuale: non rimborsano il capitale del debito.`,
    period: year === undefined ? t`Anno non disponibile` : String(year),
    chartLabel: t`Interessi annui, miliardi di euro`,
    rows,
    chartUnit: "billion",
    maximum: Math.max(100, ...rows.map(row => row.value ?? 0)),
    prompt: t`Che cosa cambia quando il debito in scadenza viene rinnovato a tassi diversi?`,
    source: civicSource(snapshot, "interest", copy)
  };
}
