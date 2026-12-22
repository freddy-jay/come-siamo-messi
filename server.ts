import { existsSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

// La cartella servita: public/ per lo sviluppo; con SITE_ROOT=dist la build di npm run build, cioè
// gli stessi file che Vercel pubblica, così un file che manca da site-assets.json risponde 404 qui
// come in produzione.
const SITE_ROOTS = { public: "./public/", dist: "./dist/" } as const;
const root = fileURLToPath(new URL(process.env["SITE_ROOT"] === "dist" ? SITE_ROOTS.dist : SITE_ROOTS.public, import.meta.url));
const port = Number.parseInt(process.env["PORT"] ?? "4173", 10);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".xml": "application/xml; charset=utf-8"
} as const;

// L'estensione arriva dalla richiesta, quindi non è una chiave nota al compilatore: la
// tabella viene letta come dizionario di sole stringhe, con lo stesso ripiego di prima.
function contentTypeFor(extension: string): string {
  const table: Readonly<Record<string, string>> = contentTypes;
  return table[extension] ?? "application/octet-stream";
}

const PLAIN_TEXT = { "Content-Type": "text/plain; charset=utf-8" } as const;

// .json/.html/.js sono serviti "no-cache" (rivalidare sempre), non "non salvare mai": con
// ETag/Last-Modified il browser può rivalidare con un 304 invece di riscaricare il corpo.
const COMPRESSIBLE = [".css", ".html", ".js", ".json", ".svg"] as const;

// I codici che un flusso emette quando è il client a chiudere per primo.
const CLIENT_ABORT_CODES = ["ERR_STREAM_PREMATURE_CLOSE", "EPIPE", "ECONNRESET", "ERR_STREAM_DESTROYED"] as const;

// split("?")[0] a runtime c'è sempre, ma il compilatore non lo sa: indexOf dice la stessa
// cosa senza indicizzare, quindi senza inventare un ramo che prima non c'era.
function beforeQuery(urlPath: string): string {
  const queryStart = urlPath.indexOf("?");
  return queryStart === -1 ? urlPath : urlPath.slice(0, queryStart);
}

export function publicPath(urlPath: string): string | null {
  let pathname: string;
  try {
    pathname = decodeURIComponent(beforeQuery(urlPath));
  } catch {
    return null; // percent-encoding malformato (es. "/%"): richiesta non servibile, non un crash
  }
  let requested = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "").replace(/\/+$/, "");
  // Indirizzi puliti come in produzione (Vercel, cleanUrls): "/ricchezza" serve
  // ricchezza.html e "/en" (una cartella) serve en/index.html.
  if (requested && !extname(requested)) {
    const directory = normalize(join(root, requested));
    requested = directory.startsWith(root) && existsSync(directory) && statSync(directory).isDirectory() ? join(requested, "index.html") : `${requested}.html`;
  }
  const resolved = normalize(join(root, requested));
  return resolved.startsWith(root) ? resolved : null;
}

// "gzip;q=0" significa che il client rifiuta gzip: cercare la sottostringa "gzip" non basta.
// Una voce esplicita per gzip vince sempre sul carattere jolly, in qualunque ordine compaia.
export function acceptsGzip(header: string | undefined): boolean {
  if (!header) return false;
  let wildcard = false;
  for (const part of header.split(",")) {
    const separator = part.indexOf(";");
    const token = (separator === -1 ? part : part.slice(0, separator)).trim().toLowerCase();
    if (token !== "gzip" && token !== "*") continue;
    const params = separator === -1 ? [] : part.slice(separator + 1).split(";");
    const quality = params.map(param => param.trim().toLowerCase()).find(param => param.startsWith("q="));
    const acceptable = !quality || Number.parseFloat(quality.slice(2)) > 0;
    if (token === "gzip") return acceptable;
    wildcard = acceptable;
  }
  return wildcard;
}

// If-None-Match ammette "*", più tag separati da virgola e il prefisso "W/" per i validatori
// deboli: su GET il confronto richiesto è quello debole, quindi "W/" va ignorato nel match.
export function matchesEtag(ifNoneMatch: string, etag: string): boolean {
  if (ifNoneMatch.trim() === "*") return true;
  const bare = (tag: string): string => tag.trim().replace(/^W\//i, "");
  return ifNoneMatch.split(",").some(candidate => bare(candidate) === bare(etag));
}

export function isNotModified(request: IncomingMessage, etag: string, mtimeMs: number): boolean {
  const ifNoneMatch = request.headers["if-none-match"];
  if (ifNoneMatch) return matchesEtag(ifNoneMatch, etag);
  const ifModifiedSince = request.headers["if-modified-since"];
  if (!ifModifiedSince) return false;
  const since = Date.parse(ifModifiedSince);
  return Number.isFinite(since) && since >= Math.floor(mtimeMs / 1000) * 1000;
}

// Un client che chiude la connessione a metà risposta è normale, non un errore da segnalare.
function isClientAbort(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  const { code } = error;
  return typeof code === "string" && CLIENT_ABORT_CODES.some(candidate => candidate === code);
}

function notFound(response: ServerResponse): void {
  response.writeHead(404, PLAIN_TEXT).end("Pagina non trovata");
}

async function respond(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD", ...PLAIN_TEXT }).end("Metodo non consentito");
    return;
  }

  // Come in produzione (Vercel, cleanUrls): chi arriva su "/ricchezza.html" viene
  // rimandato una volta per tutte su "/ricchezza", con la query intatta.
  const rawPath = beforeQuery(request.url ?? "/");
  const retired = /^\/(en\/)?in-un-grafico(?:\.html)?\/?$/.exec(rawPath);
  if (retired) {
    response.writeHead(308, { Location: retired[1] ? "/en/catalogo" : "/catalogo", ...PLAIN_TEXT }).end("Indirizzo spostato");
    return;
  }
  if (/\.html$/i.test(rawPath)) {
    const query = (request.url ?? "").slice(rawPath.length);
    // Le barre in testa si riducono a una: "//evil.com/a.html" (o "/\evil.com/a.html", che i
    // browser leggono allo stesso modo) darebbe Location "//evil.com/a", un indirizzo senza schema
    // che porta su un altro sito. Il rinvio resta sempre un percorso di questo server.
    const clean =
      rawPath
        .replace(/index\.html$/i, "")
        .replace(/\.html$/i, "")
        .replace(/^[/\\]+/, "/") || "/";
    // Il rinvio si rilegge come indirizzo di questo server e si tiene solo il percorso con la query:
    // qualunque cosa ci sia nella richiesta, Location non può uscire da qui.
    const local = new URL(clean + query, "http://localhost");
    const location = local.origin === "http://localhost" ? `${local.pathname}${local.search}` : "/";
    response.writeHead(308, { Location: location, ...PLAIN_TEXT }).end("Indirizzo spostato");
    return;
  }

  const filePath = publicPath(request.url ?? "/");
  if (!filePath) {
    notFound(response);
    return;
  }

  // Un solo open(): la dimensione dichiarata e i byte inviati vengono dallo stesso descrittore,
  // così un rename() sotto i piedi — gli script di sync riscrivono public/data/*.json mentre il
  // server gira — non può più far divergere Content-Length dal corpo effettivo.
  let file;
  try {
    file = await open(filePath, "r");
  } catch {
    notFound(response);
    return;
  }

  try {
    const stats = await file.stat();
    if (!stats.isFile()) {
      notFound(response);
      return;
    }

    const extension = extname(filePath).toLowerCase();
    const canGzip = COMPRESSIBLE.some(candidate => candidate === extension) && acceptsGzip(request.headers["accept-encoding"]);
    // Il content-coding fa parte della rappresentazione: gzip e identità non possono
    // condividere lo stesso ETag forte, o un intermediario servirebbe la variante sbagliata.
    const version = `${stats.size.toString(16)}-${Math.trunc(stats.mtimeMs).toString(16)}`;
    const etag = `"${version}${canGzip ? "-gzip" : ""}"`;

    const headers: OutgoingHttpHeaders = {
      "Content-Type": contentTypeFor(extension),
      "Cache-Control": [".json", ".html", ".js"].includes(extension) ? "no-cache" : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      ETag: etag,
      "Last-Modified": stats.mtime.toUTCString(),
      Vary: "Accept-Encoding"
    };

    if (isNotModified(request, etag, stats.mtimeMs)) {
      response.writeHead(304, headers).end();
      return;
    }

    if (canGzip) headers["Content-Encoding"] = "gzip";
    else headers["Content-Length"] = stats.size;

    response.writeHead(200, headers);
    if (request.method === "HEAD") {
      response.end();
      return;
    }

    const source = file.createReadStream({ autoClose: false });
    try {
      if (canGzip) await pipeline(source, createGzip(), response);
      else await pipeline(source, response);
    } catch (error) {
      if (!isClientAbort(error)) throw error;
    }
  } finally {
    // Se anche la chiusura fallisce non c'è più niente da dire al client: la risposta è già
    // partita, e rilanciare da qui coprirebbe l'errore vero.
    await file.close().catch(() => undefined);
  }
}

// pipeline() e open() possono fallire (EMFILE sotto carico, file sostituito, permessi): senza
// questo catch l'eccezione resterebbe non gestita e il processo — singolo — porterebbe giù il sito.
export const server = createServer((request, response) => {
  respond(request, response).catch((error: unknown) => {
    console.error(error);
    if (response.headersSent) response.destroy();
    else response.writeHead(500, PLAIN_TEXT).end("Errore interno");
  });
});

if (!process.env["COME_SIAMO_MESSI_NO_LISTEN"]) {
  server.listen(port, "127.0.0.1", () => {
    console.log(`Come siamo messi è disponibile su http://127.0.0.1:${port}`);
  });
}
