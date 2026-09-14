import type { CourseCopy, LearningUnit, LessonLocation, ReadingView } from "./types.ts";
import { PortalError } from "../errors.ts";

export function readLessonLocation(search: string, steps: readonly string[]): LessonLocation {
  const params = new URLSearchParams(search);
  return {
    view: params.get("vista") === "dati" ? "data" : "lesson",
    step: Math.max(0, steps.indexOf(params.get("passo") ?? ""))
  };
}

// Preserve the data view's own parameters, but remove the previous in-page anchor.
export function lessonHref(href: string, view: ReadingView, step?: string): string {
  const url = new URL(href, "https://www.comesiamomessi.it");
  url.hash = "";
  url.searchParams.delete("passo");
  url.searchParams.delete("vista");
  if (view === "data") url.searchParams.set("vista", "dati");
  if (step) url.searchParams.set("passo", step);
  return url.pathname + url.search;
}

// Signed magnitude around zero. Missing is never converted to a zero-length bar.
export function barExtent(value: number | null, values: readonly (number | null)[]): number | null {
  if (value === null) return null;
  const maximum = Math.max(0, ...values.filter((item): item is number => item !== null).map(Math.abs));
  return maximum === 0 ? 0 : (value / maximum) * 100;
}

export function latestRow<T extends { readonly year: number }>(rows: readonly T[]): T {
  const latest = rows.reduce<T | undefined>((result, row) => (!result || row.year > result.year ? row : result), undefined);
  if (!latest) throw new PortalError("No observations available for this course");
  return latest;
}

export function lastValue<T>(values: readonly T[]): T {
  const value = values.at(-1);
  if (value === undefined) throw new PortalError("No observations available for this lesson");
  return value;
}

export function learningNumber(value: number | null, unit: LearningUnit, copy: CourseCopy): string {
  const { t, locale } = copy;
  if (value === null) return t`Non pubblicato`;
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: unit === "percent" || unit === "points" || unit === "billion" || unit === "index" || unit === "ratio" || unit === "mortality" ? 1 : 0
  }).format(value);
  switch (unit) {
    case "euro":
      return t`${formatted} €`;
    case "billion":
      return t`${formatted} miliardi €`;
    case "percent":
      return t`${formatted}%`;
    case "points":
      return t`${formatted} punti percentuali`;
    case "people":
      return t`${formatted} persone`;
    case "mortality":
      return t`${formatted} per 100.000`;
    case "index":
    case "ratio":
    case "count":
      return formatted;
  }
}

export function billions(value: number | null): number | null {
  return value === null ? null : value / 1e9;
}

export function difference(total: number | null, part: number | null): number | null {
  return total === null || part === null ? null : total - part;
}

export function qualityNote(flags: readonly string[], copy: CourseCopy): string {
  const { t } = copy;
  return [...new Set(flags.join("").replaceAll(" ", ""))]
    .map(flag => {
      switch (flag) {
        case "p":
          return t`p: dato provvisorio`;
        case "e":
          return t`e: dato stimato`;
        case "b":
          return t`b: interruzione della serie`;
        case "d":
          return t`d: definizione diversa`;
        default:
          return t`Nota di qualità Eurostat: ${flag}`;
      }
    })
    .join(" · ");
}
