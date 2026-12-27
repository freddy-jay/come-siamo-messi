// Il download dalle fonti esterne che non passano da bdap-fetch.ts (Eurostat per famiglie,
// pensioni e debito, Banca d'Italia, MEF Dipartimento delle Finanze). Prima ogni script chiamava
// fetch con il valore di partenza `redirect: "follow"`: il controllo dell'host ufficiale si faceva
// sull'indirizzo chiesto, ma un reindirizzamento portava la richiesta altrove e il corpo arrivato
// da un altro host finiva nello snapshot senza che nessuno lo vedesse.
//
// Le regole, le stesse di sync-europe.ts e sync-euro-journey.ts:
// - i reindirizzamenti si seguono a mano (`redirect: "manual"`), al massimo MAX_REDIRECTS, e ogni
//   indirizzo, quello di partenza e quelli d'arrivo, passa dal controllo dell'host e dell'HTTPS;
// - un indirizzo fuori dall'host ufficiale ferma subito il download con OfficialHostError, senza
//   altri tentativi: un secondo tentativo andrebbe nello stesso posto;
// - se fetch ha seguito comunque un reindirizzamento (un fetchImpl che lo fa da sé),
//   `response.url` passa dallo stesso controllo;
// - uno stato HTTP che non è un successo, la rete che cade o il timeout si ritentano, con le
//   attese che gli script avevano già (800 ms per il numero del tentativo).
import { bodyExcerpt } from "./bdap-fetch.ts";
import { OfficialHostError, ScriptError, SourceHttpError } from "./errors.ts";

const USER_AGENT = "come-siamo-messi/0.2";
const MAX_REDIRECTS = 3;
const RETRY_STEP_MS = 800;
const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

// Il corpo della risposta si legge come testo o come byte: il lettore lo dice al chiamante,
// così i tentativi ripetuti coprono anche la lettura del corpo.
export type BodyReader<T> = (response: Response) => Promise<T>;

export const readText: BodyReader<string> = response => response.text();
export const readBuffer: BodyReader<Buffer> = async response => Buffer.from(await response.arrayBuffer());

export interface OfficialFetchOptions {
  // L'host ufficiale della fonte, lo stesso OFFICIAL_HOST dello script che scarica.
  readonly host: RegExp;
  readonly timeoutMs: number;
  // Quante richieste al massimo, contando la prima. Tre se non si dice altro.
  readonly attempts?: number;
  // Intestazioni in più: serve a chi chiede solo un tratto di un file grande (Range).
  readonly headers?: Readonly<Record<string, string>>;
  // Il corpo JSON di un'interrogazione: con questo la richiesta è una POST (l'API delle serie della Banca d'Italia).
  readonly jsonBody?: string;
  // I punti in cui i test sostituiscono rete e attesa.
  readonly fetchImpl?: typeof fetch;
  readonly sleep?: (milliseconds: number) => Promise<void>;
}

// L'indirizzo, se è in HTTPS sull'host ufficiale e senza credenziali né porta; altrimenti
// OfficialHostError con l'indirizzo rifiutato.
export function officialSourceUrl(value: string | URL, host: RegExp): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || !host.test(url.hostname) || url.port || url.username || url.password)
    throw new OfficialHostError(url.href, `Fonte non ufficiale rifiutata: ${url.origin}${url.pathname}`);
  return url;
}

function wait(milliseconds: number): Promise<void> {
  return new Promise<void>(resolvePromise => {
    setTimeout(resolvePromise, milliseconds);
  });
}

// Un errore che un altro tentativo può cambiare: uno stato HTTP d'errore, la rete che cade
// (fetch lancia un TypeError, anche a metà del corpo) o il timeout. Un host non ufficiale e un
// reindirizzamento che non si può seguire restano quello che sono.
function isRetryable(error: unknown): boolean {
  if (error instanceof SourceHttpError) return true;
  if (error instanceof DOMException) return error.name === "TimeoutError" || error.name === "AbortError";
  return error instanceof TypeError;
}

// Una richiesta, con i reindirizzamenti seguiti a mano: la risposta finale, già controllata.
async function fetchFollowingOfficialRedirects(
  start: URL,
  { host, timeoutMs, headers = {}, jsonBody, fetchImpl = fetch }: OfficialFetchOptions
): Promise<Response> {
  let url = start;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await fetchImpl(url, {
      headers: { Accept: "*/*", "User-Agent": USER_AGENT, ...(jsonBody === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
      ...(jsonBody === undefined ? {} : { method: "POST", body: jsonBody }),
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (response.url !== "") officialSourceUrl(response.url, host);
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    // Il corpo di un 3xx non serve: si rilascia, così la connessione non resta appesa.
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (location === null || location === "") throw new ScriptError(`Reindirizzamento senza indirizzo d'arrivo da ${url.href}`);
    url = officialSourceUrl(new URL(location, url), host);
  }
  throw new ScriptError(`Troppi reindirizzamenti da ${start.href}`);
}

// Scarica `value` dall'host ufficiale e ne legge il corpo con readBody.
export async function fetchOfficialBody<T>(value: string | URL, readBody: BodyReader<T>, options: OfficialFetchOptions): Promise<T> {
  const url = officialSourceUrl(value, options.host);
  const { attempts = 3, sleep = wait } = options;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetchFollowingOfficialRedirects(url, options);
      if (!response.ok) throw new SourceHttpError(url.href, response.status, bodyExcerpt(await response.text()));
      return await readBody(response);
    } catch (error) {
      if (attempt >= attempts || !isRetryable(error)) throw error;
      await sleep(attempt * RETRY_STEP_MS);
    }
  }
}
