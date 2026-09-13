import {
  isAnalysesSnapshot,
  isCatalogSnapshot,
  isComeVaSnapshot,
  isDebtSnapshot,
  isEuropeSnapshot,
  isIncomeSnapshot,
  isPensionsSnapshot,
  isStateAccountSnapshot,
  isTerritorialAccountsSnapshot,
  isWealthSnapshot
} from "../types.ts";
import type { SnapshotGuard } from "../types.ts";
import type { CourseCopy, CourseId, LearningCourse } from "./types.ts";
import { createIncomeCourse, createTaxesCourse, createWealthCourse } from "./household-courses.ts";
import { createAccountsCourse, createDebtCourse, createExecutionCourse, createPensionsCourse } from "./state-courses.ts";
import { createEuropeCourse, createRegionsCourse } from "./comparison-courses.ts";
import { createGrowthCourse, createLabourCourse, createTaxBurdenCourse } from "./indicator-courses.ts";
import { createSourcesCourse } from "./source-courses.ts";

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
  "catalogo"
] as const satisfies readonly CourseId[];

export function courseIdFromPath(path: string): CourseId | null {
  const normalized = path
    .replace(/^\/en(?=\/|$)/, "")
    .replace(/\.html$/, "")
    .replace(/^\/|\/$/g, "");
  return COURSE_IDS.find(id => id === normalized) ?? null;
}

// Each course reads only its own source snapshot. The renderer never fetches data.
export async function loadCourse(id: CourseId, copy: CourseCopy, load: SnapshotLoader): Promise<LearningCourse> {
  switch (id) {
    case "conti":
      return createAccountsCourse(await load("/data/state-account.json", isStateAccountSnapshot), copy);
    case "previsto-e-speso":
      return createExecutionCourse(await load("/data/analyses.json", isAnalysesSnapshot), copy);
    case "debito-pubblico":
      return createDebtCourse(await load("/data/debt.json", isDebtSnapshot), copy);
    case "pensioni":
      return createPensionsCourse(await load("/data/pensions.json", isPensionsSnapshot), copy);
    case "regioni":
      return createRegionsCourse(await load("/data/territorial-accounts.json", isTerritorialAccountsSnapshot), copy);
    case "europa":
      return createEuropeCourse(await load("/data/europe.json", isEuropeSnapshot), copy);
    case "lavoro":
      return createLabourCourse(await load("/data/come-va.json", isComeVaSnapshot), copy);
    case "crescita":
      return createGrowthCourse(await load("/data/come-va.json", isComeVaSnapshot), copy);
    case "pressione-fiscale":
      return createTaxBurdenCourse(await load("/data/come-va.json", isComeVaSnapshot), copy);
    case "le-mie-tasse":
      return createTaxesCourse(await load("/data/state-account.json", isStateAccountSnapshot), copy);
    case "redditi":
      return createIncomeCourse(await load("/data/income.json", isIncomeSnapshot), copy);
    case "ricchezza":
      return createWealthCourse(await load("/data/wealth.json", isWealthSnapshot), copy);
    case "catalogo":
      return createSourcesCourse(await load("/data/catalog.json", isCatalogSnapshot), copy);
  }
}
