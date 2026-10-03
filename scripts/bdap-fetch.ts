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
// - uno stato 400, 401, 404 o 410 non cambia con un secondo tentativo e ferma subito;
// - un reindirizzamento non si segue: un 3xx è uno stato definitivo e ferma il download, perché
//   porterebbe la richiesta fuori dal controllo di OFFICIAL_HOST fatto sull'indirizzo di partenza.
//   Chi chiede `redirect: "follow"` riceve comunque il controllo sull'indirizzo d'arrivo
//   (`response.url`): una risposta arrivata da un host non ufficiale si rifiuta;
// - un JSON o un CSV valido ma della forma sbagliata non è di questo file: è un cambio di
//   schema e lo segnala chi lo legge, con SnapshotShapeError, senza ritentare;
// - alla fine l'errore porta l'indirizzo e l'inizio del corpo che BDAP ha restituito, anche per
//   uno stato HTTP d'errore;
// - un download si può fermare da fuori con un AbortSignal (`signal`): la richiesta in corso e
//   l'attesa fra due tentativi finiscono subito, senza altri tentativi. mapLimit e
//   cancelOnFailure lo usano per fermare i fratelli al primo errore, così uno script fallito
//   non continua a scaricare da BDAP né resta vivo per i timer dei tentativi degli altri.
import { OfficialHostError, ScriptError, SourceBodyError, SourceHttpError, SourceUnavailableError } from "./errors.ts";
import { isRecord } from "./guards.ts";

const OFFICIAL_HOST = /(^|\.)rgs\.mef\.gov\.it$/i;
const USER_AGENT = "come-siamo-messi/0.3";
const EXCERPT_LENGTH = 200;
const JITTER = 0.25;
// Gli stati che un nuovo tentativo non cambia: la richiesta è sbagliata o la risorsa non
// esiste più. Tutto il resto si ritenta: 408, 425, 429, i 5xx e anche il 403 dei filtri
// anti-abuso. I 3xx si fermano a parte (isFinalStatus): con `redirect: "manual"`, il valore di
// partenza, fetch li restituisce invece di seguirli.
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
  // "manual" (il valore di partenza) dice a fetch di non seguire i reindirizzamenti: uno stato 3xx
  // allora ferma il download invece di portarlo fuori da BDAP. Con "follow" l'indirizzo d'arrivo
  // passa dallo stesso controllo dell'host di quello di partenza.
  readonly redirect?: RequestRedirect;
  // Quando scatta, la richiesta in corso e l'attesa fra due tentativi finiscono subito e non ne
  // parte un'altra. Può arrivare anche undefined: chi passa il segnale di un chiamante che non
  // ce l'ha lo inoltra così com'è.
  readonly signal?: AbortSignal | undefined;
  readonly sleep?: (milliseconds: number, signal?: AbortSignal) => Promise<void>;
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
  if (error instanceof SourceHttpError) return error.excerpt === "" ? `HTTP ${error.status}` : `HTTP ${error.status}; inizio del corpo: ${error.excerpt}`;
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

// L'attesa fra due tentativi. Se il segnale scatta, il timer si spegne subito e l'attesa finisce
// con un AbortError: un timer rimasto acceso terrebbe vivo il processo per minuti dopo l'errore.
function waitFor(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new DOMException("Scaricamento interrotto", "AbortError"));
      return;
    }
    function interrupt(): void {
      clearTimeout(timer);
      reject(new DOMException("Scaricamento interrotto", "AbortError"));
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", interrupt);
      resolve();
    }, milliseconds);
    signal?.addEventListener("abort", interrupt, { once: true });
  });
}

function warn(message: string): void {
  console.warn(message);
}

// L'inizio del corpo di una risposta d'errore, al più un paio di blocchi, poi il corpo si
// rilascia: un 5xx non va scaricato per intero e lasciarlo aperto terrebbe occupata la
// connessione. Se la lettura si interrompe resta lo stato HTTP, che è quello che conta.
async function bodyStart(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (reader === undefined) return "";
  const decoder = new TextDecoder("utf-8");
  let text = "";
  try {
    while (text.length < EXCERPT_LENGTH * 2) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value, { stream: true });
    }
  } catch {
    // Timeout o rete caduta a metà del corpo: dell'errore HTTP resta lo stato.
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return bodyExcerpt(text);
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
    redirect = "manual",
    signal: stop,
    sleep = waitFor,
    random = Math.random,
    log = warn
  } = options;
  const decoder = new TextDecoder(request.charset);
  for (let attempt = 1; ; attempt += 1) {
    try {
      stop?.throwIfAborted();
      const timeout = AbortSignal.timeout(timeoutMs);
      const response = await fetchImpl(url, {
        headers: { Accept: request.accept, "User-Agent": USER_AGENT },
        redirect,
        signal: stop === undefined ? timeout : AbortSignal.any([stop, timeout])
      });
      // Dove la risposta è arrivata davvero: dopo un reindirizzamento seguito non è più l'indirizzo
      // chiesto. Una Response costruita a mano (i test) ha url vuoto e non ha niente da ricontrollare.
      if (response.url !== "") {
        try {
          officialBdapUrl(response.url);
        } catch (error) {
          await response.body?.cancel().catch(() => undefined);
          throw error;
        }
      }
      if (!response.ok) throw new SourceHttpError(address, response.status, await bodyStart(response));
      return request.interpret(decoder.decode(await response.arrayBuffer()), address);
    } catch (error) {
      // Fermato da fuori: nessun altro tentativo e nessun involucro, l'errore che conta è quello
      // che ha fatto scattare il segnale.
      if (stop?.aborted === true) throw error;
      // Un host non ufficiale non si ritenta e non si traveste da fonte non disponibile: si rifiuta,
      // come il controllo prima del ciclo.
      if (error instanceof OfficialHostError) throw error;
      if (!isRetryable(error) || attempt >= maxAttempts) {
        throw new SourceUnavailableError(address, attempt, describeFailure(error), { cause: error });
      }
      const wait = retryDelayMs(attempt, { baseDelayMs, maxDelayMs }, random);
      log(`BDAP: ${describeFailure(error)} (tentativo ${attempt} di ${maxAttempts}, riprovo fra ${Math.round(wait / 1000)} s): ${address}`);
      await sleep(wait, stop);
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
// nell'ordine degli elementi. Al primo errore i lavoratori non prendono altri elementi e scatta il
// segnale che mapper riceve come terzo argomento: chi lo passa ai suoi download (`signal` di
// BdapFetchOptions) li ferma subito, richiesta in corso e attesa fra i tentativi comprese. Prima
// l'errore di una pagina non fermava gli altri, che continuavano a scaricare da BDAP a script già
// fallito (misurato: un catalogo fallito alla pagina 29 ha continuato fino alla 78) e tenevano
// vivo il processo con i timer dei loro tentativi, fino a 8 minuti e mezzo.
export async function mapLimit<Item, Result>(
  items: readonly Item[],
  limit: number,
  mapper: (item: Item, index: number, signal: AbortSignal) => Promise<Result>
): Promise<Result[]> {
  const results = new Array<Result>(items.length);
  const stop = new AbortController();
  let cursor = 0;
  async function worker(): Promise<void> {
    while (!stop.signal.aborted && cursor < items.length) {
      const index = cursor;
      cursor += 1;
      const item = items[index];
      // L'indice non supera mai la lunghezza: se succedesse, meglio fermarsi qui.
      if (item === undefined) throw new ScriptError(`Elemento mancante all'indice ${index}.`);
      try {
        results[index] = await mapper(item, index, stop.signal);
      } catch (error) {
        stop.abort();
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

// Esegue run con un segnale che scatta al suo primo errore: i download del gruppo (un
// Promise.all di più CSV) che ricevono il segnale si fermano subito invece di ritentare per
// minuti dopo che il gruppo è già fallito. `parent`, se c'è, li ferma anche quando fallisce un
// fratello più in alto (il gruppo dentro un mapLimit).
export async function cancelOnFailure<T>(run: (signal: AbortSignal) => Promise<T>, parent?: AbortSignal): Promise<T> {
  const own = new AbortController();
  try {
    return await run(parent === undefined ? own.signal : AbortSignal.any([own.signal, parent]));
  } catch (error) {
    own.abort();
    throw error;
  }
}

// Il gestore del .catch di uno script BDAP lanciato da riga di comando: stampa l'errore e chiude
// il processo a codice 1 appena la stampa è uscita. `process.exitCode = 1` da solo lascia vivo il
// processo finché c'è un timer o un socket aperto; con lo stop dei download non dovrebbe più
// succedere, e questo è il paracadute. Il processo si chiude nel callback di una scrittura vuota
// su stderr, che arriva dopo quella dell'errore: niente messaggio troncato.
export function exitOnFailure(error: unknown): void {
  console.error(error);
  process.stderr.write("", () => {
    process.exit(1);
  });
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
