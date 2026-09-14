import type { Translate } from "../types.ts";

export type CourseId =
  | "conti"
  | "previsto-e-speso"
  | "debito-pubblico"
  | "pensioni"
  | "regioni"
  | "europa"
  | "lavoro"
  | "crescita"
  | "pressione-fiscale"
  | "le-mie-tasse"
  | "redditi"
  | "ricchezza"
  | "sanita"
  | "catalogo";
export type ReadingView = "lesson" | "data";
export type LearningUnit = "euro" | "billion" | "percent" | "points" | "people" | "index" | "count" | "ratio" | "mortality";

export interface CourseCopy {
  readonly t: Translate;
  readonly locale: string;
  readonly dataLabel?: (label: string) => string;
}

export interface LearningRow {
  readonly label: string;
  readonly value: number | null;
  readonly range?: readonly [number, number];
  readonly quality?: string;
}

export interface LessonFrame {
  readonly label: string;
  readonly period: string;
  readonly answer: string;
  readonly rows: readonly LearningRow[];
  readonly note: string;
  readonly highlight?: string;
  readonly caption?: string;
  readonly concepts?: readonly { readonly label: string; readonly detail: string }[];
}

export interface LearningStep {
  readonly id: string;
  readonly label: string;
  readonly question: string;
  readonly explanation: readonly string[];
  readonly prompt: string;
  readonly visual: "bars" | "columns" | "wealth" | "equation" | "mechanism";
  readonly unit: LearningUnit;
  readonly frames: readonly LessonFrame[];
  readonly takeaway: string;
  readonly source?: LearningSource;
  readonly caution?: string;
}

export interface LearningSource {
  readonly label: string;
  readonly url: string;
  readonly snapshot: string;
  readonly retrievedAt: string;
  readonly note: string;
}

export interface LearningCourse {
  readonly id: CourseId;
  readonly title: string;
  readonly minutes: number;
  readonly steps: readonly LearningStep[];
  readonly source: LearningSource;
}

export interface LessonLocation {
  readonly view: ReadingView;
  readonly step: number;
}

export interface LearningState {
  view: ReadingView;
  step: number;
  dataStarted: boolean;
}
