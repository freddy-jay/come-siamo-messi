// Lo stato di una scheda nell'URL, così un link riapre la stessa lettura: la scelta della scena
// (?anno=, ?voce=…) e il confronto fra due anni di un grafico (?da.<chiave>=, ?a.<chiave>=).
// Funzioni pure sui parametri dell'URL: niente DOM, niente stato, così si provano sotto Node
// (test/chart-state.test.ts).
import type { SceneSelection, ValueMode } from "../types.ts";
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

// L'anno scelto su un grafico nel tempo, con la stessa chiave del confronto: ?anno.<chiave>=2024. Si
// scrive solo quando non è l'ultimo anno della serie, che è quello con cui la pagina si apre, così un
// link senza scelte resta pulito. Serve a chi cambia lingua o condivide il link a metà lettura: la
// pagina gemella riapre lo stesso anno invece di tornare all'ultimo (revisione del 14 dicembre 2026).
export function readChartYear(params: URLSearchParams, key: string, years: readonly number[]): number | null {
  const asked = params.get(`anno.${key}`);
  if (!asked || !/^\d{4}$/.test(asked)) return null;
  const year = Number(asked);
  return years.includes(year) ? year : null;
}

export function writeChartYear(params: URLSearchParams, key: string, years: readonly number[], year: number | null): void {
  params.delete(`anno.${key}`);
  const last = years.at(-1);
  if (year === null || last === undefined || year === last || !years.includes(year)) return;
  params.set(`anno.${key}`, String(year));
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

// I valori che una scena accetta dall'URL, campo per campo. Un link si scrive anche a mano, o resta
// da una versione vecchia della pagina: ?eta=68, un anno che la serie non ha, una voce che non
// esiste. La scena li prenderebbe per una scelta del lettore, e un'età fuori dal menu la fermava.
export type SceneUrlValues = Readonly<Record<string, readonly string[]>>;

// Delle scelte lette dall'URL restano solo quelle che la scena conosce. Un campo senza elenco non
// passa: chi legge un parametro dall'URL dice anche quali valori può avere.
export function acceptSceneUrl(restored: SceneSelection, allowed: SceneUrlValues): SceneSelection {
  const accepted: SceneSelection = {};
  for (const [field, value] of Object.entries(restored)) {
    if (value !== null && allowed[field]?.includes(String(value))) accepted[field] = value;
  }
  return accepted;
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

// Una scheda da scrivere nell'URL: il parametro che nomina la scena (null dove la pagina non ne ha
// uno), la scena, le scelte del lettore e i nomi dei parametri. force è Condividi: il lettore ha
// chiesto il link di quella scheda, anche se non ha cambiato niente.
export interface CardUrl {
  readonly sceneParam: string | null;
  readonly sceneId: string;
  readonly selection: SceneSelection;
  readonly keys: SceneUrlKeys;
  readonly owned: readonly string[];
  readonly force: boolean;
}

// Nell'URL finisce solo quello che il lettore ha cambiato. Una scheda che nessuno ha toccato non
// scrive niente, nemmeno ?scene=: il link dell'altra lingua (che si legge dall'URL) la portava con
// sé, e sull'altra pagina ?scene= faceva scorrere fino alla scheda, oltre il titolo. Le scelte di
// partenza di una scena non stanno nella scelta (la scena le legge con un ripiego), quindi non
// arrivano qui. Restituisce true se ha scritto.
export function writeCardUrl(params: URLSearchParams, card: CardUrl): boolean {
  const chosen = Object.keys(card.keys).some(field => {
    const value = card.selection[field];
    return value !== null && value !== undefined && value !== "";
  });
  if (!chosen && !card.force) return false;
  if (card.sceneParam !== null) params.set(card.sceneParam, card.sceneId);
  writeSceneUrl(params, card.selection, card.keys, card.owned);
  return true;
}

// Le schede di una pagina, per decidere dove portare chi apre un link: l'id di ogni scheda per
// scena, la prima (che sta già sotto il titolo) e le ancore che il pannello unico di prima usava
// per sé e che oggi valgono solo insieme a ?scene=.
export interface PageCards {
  readonly sceneParam: string;
  readonly cards: Readonly<Record<string, string>>;
  readonly firstCard: string;
  readonly sceneAnchors: readonly string[];
}

// L'id a cui far scorrere la pagina all'arrivo, o null per restare in cima. Un'ancora esplicita
// vince; ?scene= porta alla sua scheda, ma mai alla prima, che si vede già dall'inizio: scorrere
// fino a lei nasconderebbe la domanda e la frase-risposta. Così chi arriva dal link dell'altra
// lingua senza aver scelto niente, o avendo scelto solo nella prima scheda, resta sul titolo.
export function cardToScrollTo(params: URLSearchParams, anchor: string, page: PageCards): string | null {
  if (anchor && !page.sceneAnchors.includes(anchor)) return anchor;
  const requested = params.get(page.sceneParam);
  const card = requested !== null && Object.hasOwn(page.cards, requested) ? page.cards[requested] : undefined;
  return card === undefined || card === page.firstCard ? null : card;
}

// La rivalutazione della pagina nell'URL: ?euro=oggi quando il lettore l'ha accesa, niente quando
// no, qualunque comando l'abbia cambiata (l'interruttore delle schede o quello in cima alla home).
// Il valore di partenza, come pubblicato, non si scrive: il link dell'altra lingua porta solo
// quello che il lettore ha cambiato. app.ts lo rilegge all'arrivo.
export function writeValueModeUrl(params: URLSearchParams, mode: ValueMode): void {
  if (mode === "real") params.set("euro", "oggi");
  else params.delete("euro");
}
