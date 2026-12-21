// La parte Bing del resoconto settimanale della domanda di ricerca (scripts/search-demand.ts):
// le stesse domande fatte a Search Console, fatte a Bing Webmaster Tools con la sua chiave API.
// Come la parte Google, non scrive nulla nel repository: i numeri di Bing non sono dati del sito.
//
//   BING_WEBMASTER_KEY=… node scripts/search-demand.ts
//
// Bing risponde in modo diverso da Google, e il resoconto lo dice invece di nasconderlo:
// - i totali arrivano per giorno (GetRankAndTrafficStats), ricerche e pagine per settimana
//   (GetQueryStats, GetPageStats): una settimana conta nel periodo se la sua data vi cade;
// - Bing non incrocia ricerca e pagina in una sola chiamata, per questo le tabelle delle
//   ricerche non hanno la colonna «Pagina»;
// - la posizione è AvgImpressionPosition, la posizione media in cui il sito è stato mostrato.
// La chiave viaggia nell'indirizzo (?apikey=): nessun messaggio d'errore riporta l'indirizzo.
import { ScriptError } from "./errors.ts";
import { SITE_DOMAIN } from "./site.ts";
import type { Period, SearchRow } from "./search-demand.ts";

const API = "https://ssl.bing.com/webmaster/api.svc/json";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface BingDayRow {
  readonly day: string;
  readonly clicks: number;
  readonly impressions: number;
}

export interface BingRow extends SearchRow {
  readonly day: string;
}

export interface BingStats {
  readonly site: string;
  readonly days: readonly BingDayRow[];
  readonly queries: readonly BingRow[];
  readonly pages: readonly BingRow[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// "/Date(1794528000000)/" o "/Date(1794528000000-0800)/": i millisecondi sono già UTC, lo
// scostamento dice solo il fuso di chi ha scritto la data e non va riapplicato.
export function bingDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(value);
  if (match?.[1] === undefined) return null;
  return new Date(Number(match[1])).toISOString().slice(0, 10);
}

function entries(json: unknown, what: string): Record<string, unknown>[] {
  if (!isRecord(json)) throw new ScriptError(`Bing ${what}: la risposta non è un oggetto`);
  const rows = json["d"];
  if (!Array.isArray(rows)) throw new ScriptError(`Bing ${what}: manca l'elenco «d»`);
  return rows.filter(isRecord);
}

// Una riga di GetQueryStats o GetPageStats: in entrambe la chiave sta in «Query» (in
// GetPageStats è l'indirizzo della pagina). Le righe con un campo mancante si scartano.
export function parseStats(json: unknown, kind: "query" | "page", what: string): BingRow[] {
  return entries(json, what).flatMap(row => {
    const key = row["Query"];
    const clicks = row["Clicks"];
    const impressions = row["Impressions"];
    const position = row["AvgImpressionPosition"];
    const day = bingDay(row["Date"]);
    if (typeof key !== "string" || typeof clicks !== "number" || typeof impressions !== "number" || typeof position !== "number" || day === null) return [];
    return [{ query: kind === "query" ? key : "", page: kind === "page" ? key : "", clicks, impressions, position: Math.max(position, 0), day }];
  });
}

export function parseTraffic(json: unknown): BingDayRow[] {
  return entries(json, "GetRankAndTrafficStats").flatMap(row => {
    const clicks = row["Clicks"];
    const impressions = row["Impressions"];
    const day = bingDay(row["Date"]);
    if (typeof clicks !== "number" || typeof impressions !== "number" || day === null) return [];
    return [{ day, clicks, impressions }];
  });
}

// Il sito come Bing lo ha registrato (https://comesiamomessi.it/, senza www): fra quelli
// della chiave, quello di comesiamomessi, verificato.
export function pickBingSite(json: unknown): string {
  const sites = entries(json, "GetUserSites");
  const ours = sites.find(site => typeof site["Url"] === "string" && site["Url"].includes(SITE_DOMAIN) && site["IsVerified"] === true);
  const url = ours?.["Url"];
  if (typeof url !== "string") throw new ScriptError(`Bing: la chiave non vede un sito di ${SITE_DOMAIN} verificato`);
  return url;
}

async function call(method: string, key: string, fetchImpl: Fetch, site?: string): Promise<unknown> {
  const params = new URLSearchParams({ apikey: key });
  if (site !== undefined) params.set("siteUrl", site);
  let response: Response;
  try {
    response = await fetchImpl(`${API}/${method}?${params.toString()}`, { headers: { accept: "application/json" } });
  } catch (error) {
    // Il messaggio originale potrebbe contenere l'indirizzo, e con lui la chiave.
    throw new ScriptError(`Bing ${method}: la richiesta non è partita (${error instanceof Error ? error.name : "errore"})`);
  }
  const text = await response.text();
  if (!response.ok) throw new ScriptError(`Bing ${method}: HTTP ${response.status} ${text.replaceAll(key, "…").slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ScriptError(`Bing ${method}: la risposta non è JSON`, { cause: error });
  }
}

export async function fetchBing(key: string, fetchImpl: Fetch, site?: string): Promise<BingStats> {
  const chosen = site ?? pickBingSite(await call("GetUserSites", key, fetchImpl));
  const [traffic, queries, pages] = await Promise.all([
    call("GetRankAndTrafficStats", key, fetchImpl, chosen),
    call("GetQueryStats", key, fetchImpl, chosen),
    call("GetPageStats", key, fetchImpl, chosen)
  ]);
  return {
    site: chosen,
    days: parseTraffic(traffic),
    queries: parseStats(queries, "query", "GetQueryStats"),
    pages: parseStats(pages, "page", "GetPageStats")
  };
}

export function within<T extends { readonly day: string }>(rows: readonly T[], period: Period): T[] {
  return rows.filter(row => row.day >= period.start && row.day <= period.end);
}
