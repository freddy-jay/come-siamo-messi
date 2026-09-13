import type { SceneSelection } from "../types.ts";
import type { CompareRange } from "../context.ts";

// URL endpoints are years, never array indices. Each chart/scene owns its pair.
export function readChartCompare(params: URLSearchParams, key: string, years: readonly number[]): CompareRange | null {
  const from = params.get(`da.${key}`);
  const to = params.get(`a.${key}`);
  if (!from || !to || !/^\d{4}$/.test(from) || !/^\d{4}$/.test(to)) return null;
  const first = years.indexOf(Math.min(Number(from), Number(to)));
  const last = years.indexOf(Math.max(Number(from), Number(to)));
  return first >= 0 && last >= 0 && first !== last ? { from: first, to: last } : null;
}

export function writeChartCompare(params: URLSearchParams, key: string, years: readonly number[], range: CompareRange | null): void {
  params.delete(`da.${key}`);
  params.delete(`a.${key}`);
  const from = range ? years[range.from] : undefined;
  const to = range ? years[range.to] : undefined;
  if (from === undefined || to === undefined || from === to) return;
  params.set(`da.${key}`, String(Math.min(from, to)));
  params.set(`a.${key}`, String(Math.max(from, to)));
}

// Each scene declares its internal field -> stable URL parameter contract.
// Inflation and comparison belong to the page/chart and are preserved separately.
export type SceneUrlKeys = Readonly<Record<string, string>>;

export function readSceneUrl(params: URLSearchParams, keys: SceneUrlKeys): SceneSelection {
  const selection: SceneSelection = {};
  for (const [field, parameter] of Object.entries(keys)) {
    const value = params.get(parameter);
    if (value !== null && value !== "") selection[field] = value;
  }
  return selection;
}

export function writeSceneUrl(params: URLSearchParams, selection: SceneSelection, keys: SceneUrlKeys, ownedParameters: readonly string[]): void {
  for (const parameter of ownedParameters) params.delete(parameter);
  for (const [field, parameter] of Object.entries(keys)) {
    const value = selection[field];
    if (value !== null && value !== undefined && value !== "") params.set(parameter, String(value));
  }
}
