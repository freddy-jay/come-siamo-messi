import { existsSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";

const root = fileURLToPath(new URL("./public/", import.meta.url));
const port = Number.parseInt(process.env.PORT ?? "4173", 10);

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8"
};

const PLAIN_TEXT = { "Content-Type": "text/plain; charset=utf-8" };

// .json/.html/.js sono serviti "no-cache" (rivalidare sempre), non "non salvare mai": con
// ETag/Last-Modified il browser può rivalidare con un 304 invece di riscaricare il corpo.
const COMPRESSIBLE = new Set([".css", ".html", ".js", ".json", ".svg"]);

export function publicPath(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null; // percent-encoding malformato (es. "/%"): richiesta non servibile, non un crash
  }
  let requested = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "").replace(/\/+$/, "");
  // Indirizzi puliti come in produzione (Vercel, cleanUrls): "/ricchezza" serve
  // ricchezza.html e "/en" (una cartella) serve en/index.html.
  if (requested && !extname(requested)) {
    const directory = normalize(join(root, requested));
    requested = directory.startsWith(root) && existsSync(directory) && statSync(directory).isDirectory()
      ? join(requested, "index.html")
      : `${requested}.html`;
  }
  const resolved = normalize(join(root, requested));
  return resolved.startsWith(root) ? resolved : null;
}

// "gzip;q=0" significa che il client rifiuta gzip: cercare la sottostringa "gzip" non basta.
// Una voce esplicita per gzip vince sempre sul carattere jolly, in qualunque ordine compaia.
export function acceptsGzip(header) {
  if (!header) return false;
  let wildcard = false;
  for (const part of header.split(",")) {
    const [rawToken, ...params] = part.split(";");
    const token = rawToken.trim().toLowerCase();
    if (token !== "gzip" && token !== "*") continue;
    const quality = params.map(param => param.trim().toLowerCase()).find(param => param.startsWith("q="));
    const acceptable = !quality || Number.parseFloat(quality.slice(2)) > 0;
    if (token === "gzip") return acceptable;
    wildcard = acceptable;
  }
  return wildcard;
}

// If-None-Match ammette "*", più tag separati da virgola e il prefisso "W/" per i validatori
// deboli: su GET il confronto richiesto è quello debole, quindi "W/" va ignorato nel match.
export function matchesEtag(ifNoneMatch, etag) {
  if (ifNoneMatch.trim() === "*") return true;
  const bare = tag => tag.trim().replace(/^W\//i, "");
  return ifNoneMatch.split(",").some(candidate => bare(candidate) === bare(etag));
}

export function isNotModified(request, etag, mtimeMs) {
  const ifNoneMatch = request.headers["if-none-match"];
  if (ifNoneMatch) return matchesEtag(ifNoneMatch, etag);
  const ifModifiedSince = request.headers["if-modified-since"];
  if (!ifModifiedSince) return false;
  const since = Date.parse(ifModifiedSince);
  return Number.isFinite(since) && since >= Math.floor(mtimeMs / 1000) * 1000;
}

// Un client che chiude la connessione a metà risposta è normale, non un errore da segnalare.
function isClientAbort(error) {
  return ["ERR_STREAM_PREMATURE_CLOSE", "EPIPE", "ECONNRESET", "ERR_STREAM_DESTROYED"].includes(error?.code);
}

function notFound(response) {
  response.writeHead(404, PLAIN_TEXT).end("Pagina non trovata");
}

async function respond(request, response) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD", ...PLAIN_TEXT }).end("Metodo non consentito");
    return;
  }

  // Come in produzione (Vercel, cleanUrls): chi arriva su "/ricchezza.html" viene
  // rimandato una volta per tutte su "/ricchezza", con la query intatta.
  const rawPath = (request.url ?? "/").split("?")[0];
  if (/\.html$/i.test(rawPath)) {
    const query = (request.url ?? "").slice(rawPath.length);
    const clean = rawPath.replace(/index\.html$/i, "").replace(/\.html$/i, "") || "/";
    response.writeHead(308, { Location: clean + query, ...PLAIN_TEXT }).end("Indirizzo spostato");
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
    const canGzip = COMPRESSIBLE.has(extension) && acceptsGzip(request.headers["accept-encoding"]);
    // Il content-coding fa parte della rappresentazione: gzip e identità non possono
    // condividere lo stesso ETag forte, o un intermediario servirebbe la variante sbagliata.
    const version = `${stats.size.toString(16)}-${Math.trunc(stats.mtimeMs).toString(16)}`;
    const etag = `"${version}${canGzip ? "-gzip" : ""}"`;

    const headers = {
      "Content-Type": contentTypes[extension] ?? "application/octet-stream",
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
    await file.close().catch(() => {});
  }
}

// pipeline() e open() possono fallire (EMFILE sotto carico, file sostituito, permessi): senza
// questo catch l'eccezione resterebbe non gestita e il processo — singolo — porterebbe giù il sito.
export const server = createServer((request, response) => {
  respond(request, response).catch(error => {
    console.error(error);
    if (response.headersSent) response.destroy();
    else response.writeHead(500, PLAIN_TEXT).end("Errore interno");
  });
});

if (!process.env.COME_SIAMO_MESSI_NO_LISTEN) {
  server.listen(port, "127.0.0.1", () => {
    console.log(`Come siamo messi è disponibile su http://127.0.0.1:${port}`);
  });
}
