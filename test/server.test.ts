import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { get as httpGet } from "node:http";
import type { IncomingHttpHeaders, OutgoingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { must } from "../src/site/errors.ts";

process.env["COME_SIAMO_MESSI_NO_LISTEN"] = "1";
const { server, acceptsGzip, matchesEtag, publicPath } = await import("../server.ts");

// Niente variabile mutabile a livello di modulo per l'indirizzo: si legge server.address()
// al bisogno, una volta che before() ha messo il server in ascolto.
function serverAddress(): AddressInfo {
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("il server di test non è in ascolto su una porta TCP");
  return address;
}

function origin(): string {
  return `http://127.0.0.1:${serverAddress().port}`;
}

before(async () => {
  await new Promise<void>(resolve => {
    server.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });
});

after(
  () =>
    new Promise<void>(resolve => {
      server.close(() => {
        resolve();
      });
    })
);

void test("acceptsGzip rispetta q=0 e il carattere jolly", () => {
  assert.equal(acceptsGzip("gzip"), true);
  assert.equal(acceptsGzip("gzip, deflate, br"), true);
  assert.equal(acceptsGzip("gzip;q=0.8"), true);
  assert.equal(acceptsGzip("gzip;q=0, identity"), false, "q=0 significa «non mandarmi gzip»");
  assert.equal(acceptsGzip("identity;q=1, gzip;q=0"), false);
  assert.equal(acceptsGzip("*"), true);
  assert.equal(acceptsGzip("*;q=0"), false);
  assert.equal(acceptsGzip("*, gzip;q=0"), false, "la voce esplicita vince sul jolly");
  assert.equal(acceptsGzip("deflate"), false);
  assert.equal(acceptsGzip(undefined), false);
});

void test("matchesEtag gestisce «*», le liste e i validatori deboli", () => {
  const etag = '"abc-123"';
  assert.equal(matchesEtag('"abc-123"', etag), true);
  assert.equal(matchesEtag("*", etag), true);
  assert.equal(matchesEtag('W/"abc-123"', etag), true, "su GET il confronto richiesto è quello debole");
  assert.equal(matchesEtag('"altro", "abc-123"', etag), true);
  assert.equal(matchesEtag('"altro"', etag), false);
});

void test("publicPath non esce da public/ e non esplode sul percent-encoding malformato", () => {
  assert.equal(publicPath("/%"), null, "un percent-encoding rotto non deve lanciare");
  assert.equal(publicPath("/../server.mjs"), null);
  assert.equal(publicPath("/%2e%2e/%2e%2e/etc/passwd"), null);
  assert.ok(publicPath("/index.html"));
});

void test("una richiesta malformata risponde 404 e lascia il server in piedi", async () => {
  const broken = await fetch(`${origin()}/%`);
  assert.equal(broken.status, 404);
  const after = await fetch(`${origin()}/index.html`);
  assert.equal(after.status, 200, "il processo deve essere sopravvissuto alla richiesta precedente");
});

void test("serve index.html con ETag, Content-Length e nessuna compressione non richiesta", async () => {
  const response = await fetch(`${origin()}/`, { headers: { "Accept-Encoding": "identity" } });
  assert.equal(response.status, 200);
  assert.match(must(response.headers.get("content-type"), "content-type"), /text\/html/);
  assert.equal(response.headers.get("cache-control"), "no-cache");
  assert.equal(response.headers.get("vary"), "Accept-Encoding");
  assert.ok(response.headers.get("etag"));
  assert.equal(response.headers.get("content-encoding"), null);
  const body = await response.text();
  assert.equal(Number(response.headers.get("content-length")), Buffer.byteLength(body));
});

interface RawResponse {
  status: number | undefined;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

// fetch() decomprime da solo: per verificare che i byte sul filo siano davvero gzip serve
// una richiesta grezza, altrimenti il test passerebbe anche senza compressione.
function rawGet(path: string, headers: OutgoingHttpHeaders): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const request = httpGet({ host: "127.0.0.1", port: serverAddress().port, path, headers }, response => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => {
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) });
      });
    });
    request.on("error", reject);
  });
}

void test("comprime quando il client lo accetta e il corpo si decomprime intatto", async () => {
  const identity = await fetch(`${origin()}/index.html`, { headers: { "Accept-Encoding": "identity" } });
  const plain = await identity.text();

  const raw = await rawGet("/", { "Accept-Encoding": "gzip" });
  assert.equal(raw.headers["content-encoding"], "gzip");
  assert.equal(raw.headers["content-length"], undefined, "con gzip la lunghezza non è nota in anticipo");
  assert.ok(raw.body.length < Buffer.byteLength(plain), "il corpo sul filo deve essere più corto dell'originale");
  assert.equal(gunzipSync(raw.body).toString("utf8"), plain);
});

void test("chi rifiuta gzip riceve il corpo in chiaro", async () => {
  const raw = await rawGet("/", { "Accept-Encoding": "gzip;q=0, identity" });
  assert.equal(raw.headers["content-encoding"], undefined);
  assert.match(raw.body.toString("utf8"), /<!doctype html>/i);
});

// Indirizzi puliti come in produzione (Vercel, cleanUrls): ".html" reindirizza
// una volta per tutte, l'indirizzo senza estensione serve la pagina.
void test("gli indirizzi .html reindirizzano alla versione pulita, che viene servita", async () => {
  const redirected = await fetch(`${origin()}/ricchezza.html?scene=conti`, { redirect: "manual" });
  assert.equal(redirected.status, 308);
  assert.equal(redirected.headers.get("location"), "/ricchezza?scene=conti");

  const home = await fetch(`${origin()}/index.html`, { redirect: "manual" });
  assert.equal(home.status, 308);
  assert.equal(home.headers.get("location"), "/");

  const clean = await fetch(`${origin()}/ricchezza`);
  assert.equal(clean.status, 200);
  assert.match(must(clean.headers.get("content-type"), "content-type"), /text\/html/);
});

// "//evil.com/a.html" rimandava a Location "//evil.com/a": senza schema, il browser la legge come
// un altro sito. La richiesta è grezza perché fetch normalizzerebbe le barre rovesciate.
void test("il rinvio da .html resta sullo stesso sito anche con barre doppie o rovesciate in testa", async () => {
  const cases: readonly (readonly [string, string])[] = [
    ["//evil.com/a.html", "/evil.com/a"],
    ["///evil.com/a.html?x=1", "/evil.com/a?x=1"],
    ["/\\evil.com/a.html", "/evil.com/a"],
    ["/\\\\/evil.com/a.html", "/evil.com/a"],
    ["//index.html", "/"]
  ];
  for (const [path, location] of cases) {
    const raw = await rawGet(path, {});
    assert.equal(raw.status, 308, path);
    assert.equal(raw.headers.location, location, path);
    assert.ok(!/^[/\\]{2}/.test(raw.headers.location ?? ""), `${path}: Location senza schema verso un altro host`);
  }
});

void test("gzip e identità non condividono lo stesso ETag", async () => {
  const identity = await fetch(`${origin()}/index.html`, { headers: { "Accept-Encoding": "identity" } });
  const gzipped = await fetch(`${origin()}/index.html`, { headers: { "Accept-Encoding": "gzip" } });
  assert.notEqual(identity.headers.get("etag"), gzipped.headers.get("etag"));
});

void test("rivalida con 304 su If-None-Match, senza corpo né Content-Encoding", async () => {
  const first = await fetch(`${origin()}/index.html`, { headers: { "Accept-Encoding": "gzip" } });
  await first.arrayBuffer();
  const etag = must(first.headers.get("etag"), "etag");

  for (const value of [etag, "*", `W/${etag}`, `"vecchio", ${etag}`]) {
    const revalidated = await fetch(`${origin()}/index.html`, {
      headers: { "Accept-Encoding": "gzip", "If-None-Match": value }
    });
    assert.equal(revalidated.status, 304, `If-None-Match: ${value} doveva dare 304`);
    assert.equal(revalidated.headers.get("content-encoding"), null);
    assert.equal((await revalidated.text()).length, 0);
  }
});

void test("un ETag che non corrisponde riceve di nuovo il corpo completo", async () => {
  const response = await fetch(`${origin()}/index.html`, { headers: { "If-None-Match": '"non-esiste"' } });
  assert.equal(response.status, 200);
  assert.ok((await response.text()).length > 0);
});

void test("HEAD non manda corpo e i metodi di scrittura sono rifiutati", async () => {
  const head = await fetch(`${origin()}/index.html`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal((await head.text()).length, 0);

  const post = await fetch(`${origin()}/index.html`, { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
});

void test("una directory o un file assente danno 404, non un crash", async () => {
  assert.equal((await fetch(`${origin()}/data`)).status, 404);
  assert.equal((await fetch(`${origin()}/manca.html`)).status, 404);
  assert.equal((await fetch(`${origin()}/index.html`)).status, 200);
});

void test("una cartella come /en serve il suo index.html, con o senza barra finale", async () => {
  for (const path of ["/en", "/en/"]) {
    const response = await fetch(`${origin()}${path}`);
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /<html lang="en">/, `${path} deve servire public/en/index.html`);
  }
  const page = await fetch(`${origin()}/en/pensioni`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<html lang="en">/);
});

void test("la pagina ritirata In un grafico rimanda al catalogo nella stessa lingua", async () => {
  for (const [from, to] of [
    ["/in-un-grafico", "/catalogo"],
    ["/en/in-un-grafico", "/en/catalogo"]
  ] as const) {
    const response = await fetch(`${origin()}${from}?voce=interessi`, { redirect: "manual" });
    assert.equal(response.status, 308);
    assert.equal(response.headers.get("location"), to);
    const target = await fetch(`${origin()}${to}`);
    assert.equal(target.status, 200);
  }
});
