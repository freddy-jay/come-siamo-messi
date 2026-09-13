import {
  isAnalysesSnapshot,
  isCatalogSnapshot,
  isCivicEvidenceSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuropeSnapshot,
  isIncomeSnapshot,
  isInflationSnapshot,
  isPublishedEvidenceSnapshot,
  isStateAccountSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "../types.ts";
import type { SnapshotGuard } from "../types.ts";
import type { CourseCopy, CourseId, LearningCourse } from "./types.ts";
import {
  createPensionFutureCourse,
  createPurchasingPowerCourse,
  createDebtConsequencesCourse,
  createEuropeanOutcomesCourse,
  createHealthAccessCourse
} from "./research-courses.ts";
import {
  createBudgetChoicesCourse,
  createPromiseCheckingCourse,
  createGovernmentAttributionCourse,
  createInstitutionalResponsibilityCourse,
  createPayslipCourse,
  createTaxFairnessCourse,
  createWealthOpportunityCourse,
  createIncomeComparisonCourse,
  createIndependentJudgementCourse
} from "./civic-reading-courses.ts";

export type SnapshotLoader = <T>(path: string, guard: SnapshotGuard<T>) => Promise<T>;

export const COURSE_IDS = [
  "conti",
  "previsto-e-speso",
  "debito-pubblico",
  "pensioni",
  "regioni",
  "europa",
  "lavoro",
  "crescita",
  "pressione-fiscale",
  "le-mie-tasse",
  "redditi",
  "ricchezza",
  "sanita",
  "catalogo"
] as const satisfies readonly CourseId[];

export function courseIdFromPath(path: string): CourseId | null {
  const normalized = path
    .replace(/^\/en(?=\/|$)/, "")
    .replace(/\.html$/, "")
    .replace(/^\/|\/$/g, "");
  return COURSE_IDS.find(id => id === normalized) ?? null;
}

// The question determines which sources are needed. Independent snapshots load
// together; each section names its own source. The renderer never fetches data.
export async function loadCourse(id: CourseId, copy: CourseCopy, load: SnapshotLoader): Promise<LearningCourse> {
  switch (id) {
    case "conti":
      return createBudgetChoicesCourse(await load("/data/state-account.json", isStateAccountSnapshot), copy);
    case "previsto-e-speso":
      return createPromiseCheckingCourse(await load("/data/analyses.json", isAnalysesSnapshot), copy);
    case "debito-pubblico": {
      const [debt, civic] = await Promise.all([load("/data/debt.json", isDebtSnapshot), load("/data/civic-evidence.json", isCivicEvidenceSnapshot)]);
      return createDebtConsequencesCourse(debt, civic, copy);
    }
    case "pensioni":
      return createPensionFutureCourse(await load("/data/published-evidence.json", isPublishedEvidenceSnapshot), copy);
    case "regioni":
      return createInstitutionalResponsibilityCourse(await load("/data/territorial-accounts.json", isTerritorialAccountsSnapshot), copy);
    case "europa": {
      const [civic, europe, indicators] = await Promise.all([
        load("/data/civic-evidence.json", isCivicEvidenceSnapshot),
        load("/data/europe.json", isEuropeSnapshot),
        load("/data/come-va.json", isComeVaSnapshot)
      ]);
      return createEuropeanOutcomesCourse(civic, europe, indicators, copy);
    }
    case "sanita": {
      const [civic, europe] = await Promise.all([load("/data/civic-evidence.json", isCivicEvidenceSnapshot), load("/data/europe.json", isEuropeSnapshot)]);
      return createHealthAccessCourse(civic, europe, copy);
    }
    case "lavoro":
      return createGovernmentAttributionCourse(await load("/data/come-va.json", isComeVaSnapshot), copy);
    case "crescita": {
      const [published, prices, indicators] = await Promise.all([
        load("/data/published-evidence.json", isPublishedEvidenceSnapshot),
        load("/data/inflation.json", isInflationSnapshot),
        load("/data/come-va.json", isComeVaSnapshot)
      ]);
      return createPurchasingPowerCourse(published, prices, indicators, copy);
    }
    case "pressione-fiscale":
      return createTaxFairnessCourse(await load("/data/come-va.json", isComeVaSnapshot), copy);
    case "le-mie-tasse":
      return createPayslipCourse(await load("/data/state-account.json", isStateAccountSnapshot), copy);
    case "redditi":
      return createIncomeComparisonCourse(await load("/data/income.json", isIncomeSnapshot), copy);
    case "ricchezza":
      return createWealthOpportunityCourse(await load("/data/wealth.json", isWealthSnapshot), copy);
    case "catalogo":
      return createIndependentJudgementCourse(await load("/data/catalog.json", isCatalogSnapshot), copy);
  }
}
