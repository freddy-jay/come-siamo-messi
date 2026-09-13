import type { SceneSelection } from "../types.ts";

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
