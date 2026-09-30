// Lo stato di una scheda nell'URL, così un link riapre la stessa lettura: la scelta della scena
// (?anno=, ?voce=…) e il confronto fra due anni di un grafico (?da.<chiave>=, ?a.<chiave>=).
// Funzioni pure sui parametri dell'URL: niente DOM, niente stato, così si provano sotto Node
// (test/chart-state.test.ts).
import type { SceneSelection } from "../types.ts";
import type { CompareRange } from "../context.ts";

// Gli estremi del confronto finiscono nell'URL come anni, mai come posizioni nella serie: una
// posizione cambia significato appena Eurostat pubblica un anno nuovo, un anno no. Ogni grafico
// ha la sua coppia di parametri, con la sua chiave.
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

// Ogni scena dichiara quali delle sue scelte vanno nell'URL e con quale nome: campo interno →
// parametro stabile. I nomi sono italiani e restano uguali sotto /en, perché sono chiavi di stato
// e non testo del lettore: cambiarli con la lingua romperebbe i link condivisi fra le due versioni.
// La rivalutazione (?euro=oggi) e il confronto appartengono alla pagina e al grafico, e hanno i
// loro parametri.
export type SceneUrlKeys = Readonly<Record<string, string>>;

export function readSceneUrl(params: URLSearchParams, keys: SceneUrlKeys): SceneSelection {
  const selection: SceneSelection = {};
  for (const [field, parameter] of Object.entries(keys)) {
    const value = params.get(parameter);
    if (value !== null && value !== "") selection[field] = value;
  }
  return selection;
}

// Si tolgono prima tutti i parametri delle scene della pagina (ownedParameters), poi si scrivono
// quelli della scena attiva: passando a una scena che non ha l'anno, un ?anno= rimasto dalla scena
// di prima riaprirebbe il link su un anno che nessuno ha scelto.
export function writeSceneUrl(params: URLSearchParams, selection: SceneSelection, keys: SceneUrlKeys, ownedParameters: readonly string[]): void {
  for (const parameter of ownedParameters) params.delete(parameter);
  for (const [field, parameter] of Object.entries(keys)) {
    const value = selection[field];
    if (value !== null && value !== undefined && value !== "") params.set(parameter, String(value));
  }
}
