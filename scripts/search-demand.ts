// Che cosa cercano le persone che arrivano al sito da Google: un resoconto settimanale dai dati
// di Search Console, per decidere quale titolo, quale risposta o quale pagina nuova serve.
// Non fa parte di npm run check e non scrive nulla nel repository: i numeri di Search Console
// non sono dati del sito e non entrano in public/ né nei documenti. Stampa il resoconto in
// Markdown su stdout, o in --out, un percorso fuori dal repository.
//
//   GSC_SERVICE_ACCOUNT_JSON='{…}' BING_WEBMASTER_KEY=… node scripts/search-demand.ts
//   node scripts/search-demand.ts --days 28 --out /tmp/domanda.md
//
// Con BING_WEBMASTER_KEY il resoconto aggiunge una sezione Bing (scripts/bing-webmaster.ts) sugli
// stessi periodi. Le due fonti sono indipendenti: se una manca o non risponde, il resoconto esce
// con l'altra e dice perché la prima non c'è; lo script finisce con codice 1 se una è fallita.
//
// La chiave è quella di un account di servizio aggiunto alla proprietà di Search Console con
// accesso «Limitato»; lo script chiede solo l’ambito di sola lettura. Confronta gli ultimi
// --days giorni con i --days precedenti, lasciando fuori gli ultimi tre giorni, che Search
// Console completa in ritardo.
import { createSign } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { type BingStats, fetchBing, within } from "./bing-webmaster.ts";
import { ScriptError } from "./errors.ts";
import { SITE_DOMAIN } from "./site.ts";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://searchconsole.googleapis.com/webmasters/v3";
const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const DATA_LAG_DAYS = 3;
const ROW_LIMIT = 5000;
const REPO_ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));

export interface ServiceAccount {
  readonly clientEmail: string;
  readonly privateKey: string;
}

export interface SearchRow {
  readonly query: string;
  readonly page: string;
  readonly clicks: number;
  readonly impressions: number;
  readonly position: number;
}

export interface Period {
  readonly start: string;
  readonly end: string;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseServiceAccount(raw: string | undefined): ServiceAccount {
  if (raw === undefined || raw.trim() === "") throw new ScriptError("Manca GSC_SERVICE_ACCOUNT_JSON nell’ambiente");
  // Il valore può essere il file JSON così com'è o lo stesso file codificato in base64 (comodo
  // da incollare in un campo di una riga): un JSON comincia con «{».
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw.trim(), "base64").toString("utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new ScriptError("GSC_SERVICE_ACCOUNT_JSON non è un JSON valido, né JSON in base64", { cause: error });
  }
  if (!isRecord(parsed)) throw new ScriptError("GSC_SERVICE_ACCOUNT_JSON non è un oggetto");
  const clientEmail = parsed["client_email"];
  const privateKey = parsed["private_key"];
  if (typeof clientEmail !== "string" || typeof privateKey !== "string") {
    throw new ScriptError("GSC_SERVICE_ACCOUNT_JSON non ha client_email e private_key");
  }
  return { clientEmail, privateKey: privateKey.replace(/\\n/g, "\n") };
}

function base64url(text: string | Buffer): string {
  return Buffer.from(text).toString("base64url");
}

export function signedAssertion(account: ServiceAccount, nowSeconds: number): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({ iss: account.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${base64url(signer.sign(account.privateKey))}`;
}

async function readJson(response: Response, what: string): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!response.ok) throw new ScriptError(`${what}: HTTP ${response.status} ${text.slice(0, 300)}`);
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed)) throw new ScriptError(`${what}: la risposta non è un oggetto`);
  return parsed;
}

export async function accessToken(account: ServiceAccount, fetchImpl: Fetch, nowSeconds: number): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion: signedAssertion(account, nowSeconds)
  });
  const json = await readJson(await fetchImpl(TOKEN_URL, { method: "POST", body }), "Token Google");
  const token = json["access_token"];
  if (typeof token !== "string") throw new ScriptError("Token Google: manca access_token");
  return token;
}

// La proprietà del sito: un dominio (sc-domain:) vince su un prefisso URL, perché copre www e
// http insieme. Fra le proprietà visibili all’account si sceglie quella di comesiamomessi.
export function pickSite(siteUrls: readonly string[]): string {
  const ours = siteUrls.filter(url => url.includes(SITE_DOMAIN));
  const domain = ours.find(url => url.startsWith("sc-domain:"));
  const chosen = domain ?? ours[0];
  if (chosen === undefined) {
    throw new ScriptError(`L’account di servizio non vede la proprietà del sito (vede: ${siteUrls.join(", ") || "nessuna"})`);
  }
  return chosen;
}

async function listSites(token: string, fetchImpl: Fetch): Promise<string[]> {
  const json = await readJson(await fetchImpl(`${API}/sites`, { headers: { authorization: `Bearer ${token}` } }), "Elenco proprietà");
  const entries = json["siteEntry"];
  if (!Array.isArray(entries)) return [];
  return entries.flatMap(entry => (isRecord(entry) && typeof entry["siteUrl"] === "string" ? [entry["siteUrl"]] : []));
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function periods(today: Date, days: number): { readonly current: Period; readonly previous: Period } {
  const day = 86_400_000;
  const end = today.getTime() - DATA_LAG_DAYS * day;
  const start = end - (days - 1) * day;
  return {
    current: { start: isoDay(new Date(start)), end: isoDay(new Date(end)) },
    previous: { start: isoDay(new Date(start - days * day)), end: isoDay(new Date(start - day)) }
  };
}

// Le righe per ricerca e pagina lasciano fuori le ricerche rare che Google anonimizza, e con loro
// i loro clic: su un sito piccolo sono la maggior parte. Le righe per sola pagina li contano tutti,
// per questo totali e pagine si leggono da quelle (query vuota), le ricerche dalle altre.
export function parseRows(json: Record<string, unknown>, byQuery = true): SearchRow[] {
  const rows = json["rows"];
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => {
    if (!isRecord(row)) return [];
    const keys = row["keys"];
    const { clicks, impressions, position } = row;
    if (!Array.isArray(keys) || keys.some(key => typeof key !== "string")) return [];
    if (typeof clicks !== "number" || typeof impressions !== "number" || typeof position !== "number") return [];
    const first: unknown = keys[0];
    const second: unknown = keys[1];
    if (typeof first !== "string") return [];
    if (!byQuery) return [{ query: "", page: first, clicks, impressions, position }];
    if (typeof second !== "string") return [];
    return [{ query: first, page: second, clicks, impressions, position }];
  });
}

async function queryRows(token: string, site: string, period: Period, fetchImpl: Fetch, byQuery: boolean): Promise<SearchRow[]> {
  const url = `${API}/sites/${encodeURIComponent(site)}/searchAnalytics/query`;
  const body = JSON.stringify({
    startDate: period.start,
    endDate: period.end,
    dimensions: byQuery ? ["query", "page"] : ["page"],
    rowLimit: ROW_LIMIT,
    dataState: "final"
  });
  const json = await readJson(
    await fetchImpl(url, { method: "POST", body, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } }),
    `Search Analytics ${period.start}…${period.end}`
  );
  return parseRows(json, byQuery);
}

interface Totals {
  readonly clicks: number;
  readonly impressions: number;
  readonly position: number;
}

// La posizione media pesata sulle impressioni, come la calcola Search Console sulle righe.
export function totals(rows: readonly SearchRow[]): Totals {
  const clicks = rows.reduce((sum, row) => sum + row.clicks, 0);
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  const weighted = rows.reduce((sum, row) => sum + row.position * row.impressions, 0);
  return { clicks, impressions, position: impressions > 0 ? weighted / impressions : 0 };
}

function groupBy(rows: readonly SearchRow[], key: (row: SearchRow) => string): Map<string, SearchRow[]> {
  const groups = new Map<string, SearchRow[]>();
  for (const row of rows) {
    const name = key(row);
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return groups;
}

// Il percorso della pagina, senza dominio: /pensioni, /en/pensioni, / per la home.
export function pagePath(page: string): string {
  try {
    const url = new URL(page);
    return `${url.pathname}${url.hash}`;
  } catch {
    return page;
  }
}

export interface QueryLine extends Totals {
  readonly query: string;
  readonly page: string;
  readonly previousImpressions: number;
}

export function queryLines(current: readonly SearchRow[], previous: readonly SearchRow[]): QueryLine[] {
  const before = groupBy(previous, row => row.query);
  return [...groupBy(current, row => row.query)].map(([query, rows]) => {
    const top = [...rows].sort((a, b) => b.impressions - a.impressions)[0];
    return {
      query,
      page: top === undefined ? "" : pagePath(top.page),
      ...totals(rows),
      previousImpressions: totals(before.get(query) ?? []).impressions
    };
  });
}

const number = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function ctr(line: Totals): string {
  return line.impressions > 0 ? `${decimal.format((100 * line.clicks) / line.impressions)}%` : "–";
}

function cell(text: string): string {
  return text.replace(/[\\|]/g, match => `\\${match}`);
}

function table(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return "_Nessuna riga._\n";
  return (
    [`| ${headers.join(" | ")} |`, `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map(row => `| ${row.map(cell).join(" | ")} |`)].join("\n") + "\n"
  );
}

function change(now: number, before: number): string {
  if (before === 0) return now > 0 ? "nuova" : "–";
  const delta = now - before;
  return `${delta >= 0 ? "+" : "−"}${number.format(Math.abs(delta))}`;
}

// Il resoconto: i totali con il periodo prima, le pagine, poi tre elenchi da cui nasce il lavoro
// della settimana. «Quasi in prima pagina»: posizione fra 4 e 20 con abbastanza impressioni, un
// titolo o una risposta migliori possono portarle su. «Viste e non scelte»: impressioni senza
// clic, il titolo non risponde a quello che la persona cerca. «In crescita»: le ricerche che
// salgono di più, una domanda nuova da coprire.
export function report(
  site: string,
  span: { readonly current: Period; readonly previous: Period },
  current: readonly SearchRow[],
  previous: readonly SearchRow[],
  pagesNow: readonly SearchRow[] = current,
  pagesBefore: readonly SearchRow[] = previous
): string {
  const now = totals(pagesNow);
  const before = totals(pagesBefore);
  const named = totals(current);
  const lines = queryLines(current, previous);
  const pages = [...groupBy(pagesNow, row => pagePath(row.page))]
    .map(([page, rows]) => ({ page, ...totals(rows), previousClicks: totals(pagesBefore.filter(row => pagePath(row.page) === page)).clicks }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, 25);
  const nearFirst = lines
    .filter(line => line.position >= 4 && line.position <= 20 && line.impressions >= 10)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 20);
  const unchosen = lines
    .filter(line => line.clicks === 0 && line.impressions >= 10)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 20);
  const rising = lines
    .filter(line => line.impressions - line.previousImpressions >= 5)
    .sort((a, b) => b.impressions - b.previousImpressions - (a.impressions - a.previousImpressions))
    .slice(0, 20);
  const queryRow = (line: QueryLine): string[] => [
    line.query,
    line.page,
    number.format(line.impressions),
    number.format(line.clicks),
    ctr(line),
    decimal.format(line.position)
  ];
  const queryHeaders = ["Ricerca", "Pagina", "Impressioni", "Clic", "CTR", "Posizione"];
  return [
    `# Che cosa si cerca: ${span.current.start} – ${span.current.end}\n`,
    `Proprietà ${site}, confronto con ${span.previous.start} – ${span.previous.end}. Totali e pagine contano tutti i clic; le tabelle per ricerca solo quelli delle ricerche che Google mostra: ${number.format(named.clicks)} clic su ${number.format(now.clicks)}, ${number.format(named.impressions)} impressioni su ${number.format(now.impressions)}.\n`,
    "## Totali\n",
    table(
      ["", "Ora", "Prima", "Differenza"],
      [
        ["Clic", number.format(now.clicks), number.format(before.clicks), change(now.clicks, before.clicks)],
        ["Impressioni", number.format(now.impressions), number.format(before.impressions), change(now.impressions, before.impressions)],
        ["CTR", ctr(now), ctr(before), ""],
        ["Posizione media", decimal.format(now.position), decimal.format(before.position), ""]
      ]
    ),
    "## Pagine\n",
    table(
      ["Pagina", "Clic", "Prima", "Impressioni", "CTR", "Posizione"],
      pages.map(page => [
        page.page,
        number.format(page.clicks),
        number.format(page.previousClicks),
        number.format(page.impressions),
        ctr(page),
        decimal.format(page.position)
      ])
    ),
    "## Quasi in prima pagina\n",
    "Posizione media fra 4 e 20, almeno 10 impressioni: un titolo o una risposta più vicini alla ricerca possono farle salire.\n",
    table(queryHeaders, nearFirst.map(queryRow)),
    "## Viste e non scelte\n",
    "Almeno 10 impressioni e nessun clic: il titolo nei risultati non risponde alla ricerca.\n",
    table(queryHeaders, unchosen.map(queryRow)),
    "## In crescita\n",
    "Le ricerche con più impressioni in più rispetto al periodo prima: domande nuove da coprire.\n",
    table(
      ["Ricerca", "Pagina", "Impressioni", "Prima", "Clic", "Posizione"],
      rising.map(line => [
        line.query,
        line.page,
        number.format(line.impressions),
        number.format(line.previousImpressions),
        number.format(line.clicks),
        decimal.format(line.position)
      ])
    )
  ].join("\n");
}

// La sezione Bing: totali dai giorni, pagine e ricerche dalle settimane che cadono nel periodo.
// La posizione media viene dalle righe per pagina, che coprono tutte le impressioni.
export function bingReport(stats: BingStats, span: { readonly current: Period; readonly previous: Period }): string {
  const days = (period: Period): Totals => {
    const rows = within(stats.days, period);
    const pagePosition = totals(within(stats.pages, period)).position;
    return { clicks: rows.reduce((sum, row) => sum + row.clicks, 0), impressions: rows.reduce((sum, row) => sum + row.impressions, 0), position: pagePosition };
  };
  const now = days(span.current);
  const before = days(span.previous);
  const pagesBefore = within(stats.pages, span.previous);
  const pages = [...groupBy(within(stats.pages, span.current), row => pagePath(row.page))]
    .map(([page, rows]) => ({ page, ...totals(rows), previousClicks: totals(pagesBefore.filter(row => pagePath(row.page) === page)).clicks }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, 25);
  const queriesBefore = groupBy(within(stats.queries, span.previous), row => row.query);
  const queries = [...groupBy(within(stats.queries, span.current), row => row.query)]
    .map(([query, rows]) => ({ query, ...totals(rows), previousImpressions: totals(queriesBefore.get(query) ?? []).impressions }))
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
    .slice(0, 30);
  return [
    "# Bing\n",
    `Sito ${stats.site} in Bing Webmaster Tools, stessi periodi. Bing dà i totali per giorno, ricerche e pagine per settimana: una settimana conta se la sua data cade nel periodo, quindi i due conteggi possono differire di qualche giorno. Bing non incrocia ricerca e pagina, per questo le ricerche non hanno la pagina.\n`,
    "## Bing: totali\n",
    table(
      ["", "Ora", "Prima", "Differenza"],
      [
        ["Clic", number.format(now.clicks), number.format(before.clicks), change(now.clicks, before.clicks)],
        ["Impressioni", number.format(now.impressions), number.format(before.impressions), change(now.impressions, before.impressions)],
        ["CTR", ctr(now), ctr(before), ""],
        ["Posizione media", decimal.format(now.position), decimal.format(before.position), ""]
      ]
    ),
    "## Bing: pagine\n",
    table(
      ["Pagina", "Clic", "Prima", "Impressioni", "CTR", "Posizione"],
      pages.map(page => [
        page.page,
        number.format(page.clicks),
        number.format(page.previousClicks),
        number.format(page.impressions),
        ctr(page),
        decimal.format(page.position)
      ])
    ),
    "## Bing: ricerche\n",
    "Le ricerche con più impressioni nel periodo, con quelle del periodo prima.\n",
    table(
      ["Ricerca", "Impressioni", "Prima", "Clic", "CTR", "Posizione"],
      queries.map(line => [
        line.query,
        number.format(line.impressions),
        number.format(line.previousImpressions),
        number.format(line.clicks),
        ctr(line),
        decimal.format(line.position)
      ])
    )
  ].join("\n");
}

function failed(source: string, error: unknown): string {
  return `# ${source}\n\n_Sezione assente: ${error instanceof Error ? error.message : String(error)}_\n`;
}

async function googleSection(days: number, site: string | undefined): Promise<string> {
  const account = parseServiceAccount(process.env["GSC_SERVICE_ACCOUNT_JSON"]);
  const token = await accessToken(account, fetch, Math.floor(Date.now() / 1000));
  const chosen = site ?? pickSite(await listSites(token, fetch));
  const span = periods(new Date(), days);
  const [current, previous, pagesNow, pagesBefore] = await Promise.all([
    queryRows(token, chosen, span.current, fetch, true),
    queryRows(token, chosen, span.previous, fetch, true),
    queryRows(token, chosen, span.current, fetch, false),
    queryRows(token, chosen, span.previous, fetch, false)
  ]);
  return report(chosen, span, current, previous, pagesNow, pagesBefore);
}

async function bingSection(days: number, site: string | undefined): Promise<string> {
  const key = process.env["BING_WEBMASTER_KEY"];
  if (key === undefined || key.trim() === "") throw new ScriptError("Manca BING_WEBMASTER_KEY nell’ambiente");
  return bingReport(await fetchBing(key.trim(), fetch, site), periods(new Date(), days));
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { days: { type: "string", default: "28" }, out: { type: "string" }, site: { type: "string" }, "bing-site": { type: "string" } }
  });
  const days = Number(values.days);
  if (!Number.isInteger(days) || days < 1 || days > 480) throw new ScriptError(`--days deve essere un intero fra 1 e 480, non ${values.days}`);
  const out = values.out === undefined ? undefined : resolve(values.out);
  if (out?.startsWith(`${REPO_ROOT}/`) === true)
    throw new ScriptError("--out deve stare fuori dal repository: i dati di Search Console e di Bing non si committano");
  const [google, bing] = await Promise.allSettled([googleSection(days, values.site), bingSection(days, values["bing-site"])]);
  const text = [
    google.status === "fulfilled" ? google.value : failed("Google", google.reason),
    bing.status === "fulfilled" ? bing.value : failed("Bing", bing.reason)
  ].join("\n");
  if (out === undefined) process.stdout.write(text);
  else await writeFile(out, text);
  for (const [source, result] of [
    ["Google", google],
    ["Bing", bing]
  ] as const) {
    if (result.status === "rejected") {
      console.error(`${source}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
      process.exitCode = 1;
    }
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
