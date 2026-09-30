// Il download dei dati BDAP in un punto solo: qui si decide che cosa è una risposta buona,
// quando ritentare e come fallire. Prima ogni script aveva la sua copia di fetch con un
// ritentativo che scattava solo su `!response.ok`, ma BDAP risponde anche HTTP 200 con
// dentro un JSON d'errore al posto del CSV: il corpo finiva nel parser e l'errore che si
// leggeva era "Colonna mancante", che punta nella direzione sbagliata (issue #14).
//
// Le regole, tutte visibili da qui:
// - un corpo che non è quello chiesto (JSON o HTML dove serve un CSV, `success: false` di
//   CKAN, corpo vuoto) è un errore ritentabile, con attesa crescente fra un tentativo e
//   l'altro;
// - uno stato 400, 401, 404 o 410, o un reindirizzamento non seguito, non cambia con un
//   secondo tentativo e ferma subito;
// - un JSON o un CSV valido ma della forma sbagliata non è di questo file: è un cambio di
//   schema e lo segnala chi lo legge, con SnapshotShapeError, senza ritentare;
// - alla fine l'errore porta l'indirizzo e l'inizio del corpo che BDAP ha restituito.
import { OfficialHostError, ScriptError, SourceBodyError, SourceHttpError, SourceUnavailableError } from "./errors.ts";
import { isRecord } from "./guards.ts";

const OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
const USER_AGENT = "come-siamo-messi/0.3";
const EXCERPT_LENGTH = 200;
const JITTER = 0.25;
// Gli stati che un nuovo tentativo non cambia: la richiesta è sbagliata o la risorsa non
// esiste più. Tutto il resto si ritenta: 408, 425, 429, i 5xx e anche il 403 dei filtri
// anti-abuso. I 3xx si fermano a parte: arrivano solo con `redirect: "manual"`.
const FINAL_STATUSES: ReadonlySet<number> = new Set([400, 401, 404, 410]);

// I valori quando il chiamante non dice altro. Cinque tentativi con attese di 2, 4, 8 e 16
// secondi (più fino al 25% di scarto casuale) danno alla fonte mezzo minuto per riprendersi;
// il timeout copre anche la lettura del corpo, quindi una risposta appesa finisce in un
// nuovo tentativo invece di bloccare lo script.
export const BDAP_FETCH_DEFAULTS = {
  maxAttempts: 5,
  baseDelayMs: 2_000,
  maxDelayMs: 60_000,
  timeoutMs: 120_000
} as const;

// I punti in cui i test sostituiscono rete e attesa: senza queste opzioni si usano fetch, i
// timer veri e console.warn.
export interface BdapFetchOptions {
  readonly fetchImpl?: typeof fetch;
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly timeoutMs?: number;
  // "manual" dice a fetch di non seguire i reindirizzamenti: uno stato 3xx allora ferma il
  // download invece di portarlo fuori da BDAP.
  readonly redirect?: RequestRedirect;
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly random?: () => number;
  readonly log?: (message: string) => void;
}

interface RetryDelays {
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
}

// Il corpo di una risposta letto e controllato: JSON con un payload, oppure il motivo per cui
// il corpo non è quello atteso.
export type BdapJson = { readonly payload: unknown } | { readonly problem: string };

// ---------------------------------------------------------------------------
// Che cosa è un corpo sbagliato
// ---------------------------------------------------------------------------

// I primi caratteri del corpo, su una riga: quello che il messaggio d'errore mostra.
export function bodyExcerpt(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > EXCERPT_LENGTH ? `${flat.slice(0, EXCERPT_LENGTH)}…` : flat;
}

// Il testo senza il BOM che alcuni dump portano davanti.
function withoutBom(text: string): string {
  return text.replace(/^\uFEFF/, "");
}

// Il payload se il testo è JSON, altrimenti null. Il payload è a sua volta incapsulato,
// perché `null` è un JSON valido.
function tryParseJson(body: string): { readonly value: unknown } | null {
  try {
    const value: unknown = JSON.parse(body);
    return { value };
  } catch {
    return null;
  }
}

// Il dettaglio che CKAN mette in `error` ({ __type, message }) o che altri servizi scrivono
// come testo, fra parentesi; vuoto se il payload non dice niente di più.
function errorDetail(payload: Readonly<Record<string, unknown>>): string {
  const error = payload["error"];
  const parts: string[] = [];
  if (isRecord(error)) {
    for (const key of ["__type", "message"]) {
      const value = error[key];
      if (typeof value === "string" && value !== "") parts.push(value);
    }
  } else if (typeof error === "string" && error !== "") {
    parts.push(error);
  }
  return parts.length === 0 ? "" : ` (${parts.join(": ")})`;
}

// La busta d'errore: `success: false` di CKAN, o qualunque oggetto con un campo `error`
// pieno. Le risposte buone di CKAN (help, success, result) e dell'OData (d) non ne hanno.
function envelopeProblem(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  if (payload["success"] === false) return `BDAP ha risposto success: false${errorDetail(payload)}`;
  if (payload["error"]) return `BDAP ha risposto con un errore${errorDetail(payload)}`;
  return null;
}

// Legge un corpo che deve essere JSON. Non è una risposta buona: un corpo vuoto o non JSON,
// o la busta d'errore. Tutto il resto passa così com'è: che abbia la forma giusta lo
// controlla chi lo usa.
export function parseBdapJson(text: string): BdapJson {
  const body = withoutBom(text).trim();
  if (body === "") return { problem: "il corpo è vuoto invece di un JSON" };
  const parsed = tryParseJson(body);
  if (parsed === null) return { problem: "il corpo non è un JSON valido" };
  const problem = envelopeProblem(parsed.value);
  return problem === null ? { payload: parsed.value } : { problem };
}

// Perché un corpo che doveva essere un CSV non lo è; null se può esserlo. I CSV di BDAP
// cominciano con l'intestazione (una parola o un testo fra virgolette): un JSON, una pagina
// HTML o un corpo vuoto non sono mai un CSV, e sono le tre forme con cui BDAP risponde male.
export function csvBodyProblem(text: string): string | null {
  const body = withoutBom(text).trimStart();
  if (body === "") return "il corpo è vuoto invece di un CSV";
  const first = body.charAt(0);
  if (first === "<") return "il corpo è HTML o XML invece di un CSV";
  if (first === "{" || first === "[") {
    const parsed = tryParseJson(body);
    const envelope = parsed === null ? null : envelopeProblem(parsed.value);
    return `il corpo è un JSON invece di un CSV${envelope === null ? "" : ` (${envelope})`}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rete, tentativi e attese
// ---------------------------------------------------------------------------

// L'attesa prima del tentativo successivo a `attempt`: raddoppia a ogni tentativo fino a
// maxDelayMs, con uno scarto casuale fino al 25% perché i download in parallelo non
// riprovino tutti nello stesso istante.
export function retryDelayMs(attempt: number, { baseDelayMs, maxDelayMs }: RetryDelays, random: () => number): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  return Math.round(exponential * (1 + JITTER * random()));
}

function isFinalStatus(status: number): boolean {
  return FINAL_STATUSES.has(status) || (status >= 300 && status < 400);
}

// Un errore che un altro tentativo può cambiare: un corpo sbagliato, uno stato non definitivo,
// la rete che cade (fetch lancia un TypeError, anche a metà del corpo) o il timeout.
function isRetryable(error: unknown): boolean {
  if (error instanceof SourceBodyError) return true;
  if (error instanceof SourceHttpError) return !isFinalStatus(error.status);
  if (error instanceof DOMException) return error.name === "TimeoutError" || error.name === "AbortError";
  return error instanceof TypeError;
}

// Il motivo dell'ultimo errore, senza ripetere l'indirizzo che il messaggio finale ha già.
function describeFailure(error: unknown): string {
  if (error instanceof SourceBodyError) return `${error.problem}; inizio del corpo: ${error.excerpt === "" ? "(vuoto)" : error.excerpt}`;
  if (error instanceof SourceHttpError) return `HTTP ${error.status}`;
  if (error instanceof Error) return error.cause instanceof Error ? `${error.message} (${error.cause.message})` : error.message;
  return String(error);
}

function officialBdapUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || !OFFICIAL_HOST.test(url.hostname) || url.port || url.username || url.password) {
    throw new OfficialHostError(value, `Fonte BDAP non ufficiale rifiutata: ${url.origin}${url.pathname}`);
  }
  return url;
}

function waitFor(milliseconds: number): Promise<void> {
  return new Promise<void>(resolve => {
    setTimeout(resolve, milliseconds);
  });
}

function warn(message: string): void {
  console.warn(message);
}

interface BodyRequest<T> {
  readonly accept: string;
  readonly charset: "windows-1252" | "utf-8";
  // Riconosce un corpo sbagliato con SourceBodyError; restituisce il valore buono.
  readonly interpret: (text: string, url: string) => T;
}

async function fetchBdapBody<T>(address: string, request: BodyRequest<T>, options: BdapFetchOptions): Promise<T> {
  // Il controllo dell'host viene prima di qualsiasi richiesta e fuori dal ciclo: un indirizzo
  // non ufficiale non si ritenta, si rifiuta.
  const url = officialBdapUrl(address);
  const {
    fetchImpl = fetch,
    maxAttempts = BDAP_FETCH_DEFAULTS.maxAttempts,
    baseDelayMs = BDAP_FETCH_DEFAULTS.baseDelayMs,
    maxDelayMs = BDAP_FETCH_DEFAULTS.maxDelayMs,
    timeoutMs = BDAP_FETCH_DEFAULTS.timeoutMs,
    redirect = "follow",
    sleep = waitFor,
    random = Math.random,
    log = warn
  } = options;
  const decoder = new TextDecoder(request.charset);
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        headers: { Accept: request.accept, "User-Agent": USER_AGENT },
        redirect,
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) throw new SourceHttpError(address, response.status);
      return request.interpret(decoder.decode(await response.arrayBuffer()), address);
    } catch (error) {
      if (!isRetryable(error) || attempt >= maxAttempts) {
        throw new SourceUnavailableError(address, attempt, describeFailure(error), { cause: error });
      }
      const wait = retryDelayMs(attempt, { baseDelayMs, maxDelayMs }, random);
      log(`BDAP: ${describeFailure(error)} (tentativo ${attempt} di ${maxAttempts}, riprovo fra ${Math.round(wait / 1000)} s): ${address}`);
      await sleep(wait);
    }
  }
}

// Un CSV di BDAP, decodificato come windows-1252 (la codifica con cui il MEF pubblica i
// dump). Un corpo che non è un CSV ferma il download con l'inizio di quello che BDAP ha
// risposto, dopo i tentativi.
export function fetchBdapCsv(address: string, options: BdapFetchOptions = {}): Promise<string> {
  return fetchBdapBody(
    address,
    {
      accept: "text/csv",
      charset: "windows-1252",
      interpret: (text, url) => {
        const problem = csvBodyProblem(text);
        if (problem !== null) throw new SourceBodyError(url, problem, bodyExcerpt(text));
        return text;
      }
    },
    options
  );
}

// Applica mapper a ogni elemento con al più `limit` chiamate insieme e restituisce i risultati
// nell'ordine degli elementi. Al primo errore i lavoratori non prendono altri elementi: prima
// l'errore di una pagina non fermava gli altri, che continuavano a scaricare da BDAP a script
// già fallito (misurato: un catalogo fallito alla pagina 29 ha continuato fino alla 78).
export async function mapLimit<Item, Result>(items: readonly Item[], limit: number, mapper: (item: Item, index: number) => Promise<Result>): Promise<Result[]> {
  const results = new Array<Result>(items.length);
  let cursor = 0;
  let failed = false;
  async function worker(): Promise<void> {
    while (!failed && cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      // L'indice non supera mai la lunghezza: se succedesse, meglio fermarsi qui.
      if (item === undefined) throw new ScriptError(`Elemento mancante all'indice ${index}.`);
      try {
        results[index] = await mapper(item, index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// Un JSON di BDAP (l'API CKAN o l'OData), come valore ignoto: `success: false`, un campo
// `error`, un corpo vuoto o non JSON fermano il download dopo i tentativi. La forma del
// payload si controlla a valle.
export function fetchBdapJson(address: string, options: BdapFetchOptions = {}): Promise<unknown> {
  return fetchBdapBody(
    address,
    {
      accept: "application/json",
      charset: "utf-8",
      interpret: (text, url) => {
        const parsed = parseBdapJson(text);
        if ("problem" in parsed) throw new SourceBodyError(url, parsed.problem, bodyExcerpt(text));
        return parsed.payload;
      }
    },
    options
  );
}
