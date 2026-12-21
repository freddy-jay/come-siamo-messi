import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { INDEXNOW_KEY, ORIGIN, changedUrls, pageUrl, payload, previousProductionSha, sitemapLocations, submit } from "../scripts/indexnow.ts";

const root = new URL("../", import.meta.url);
const readText = (path: string): Promise<string> => readFile(new URL(path, root), "utf8");

void test("indexnow: la chiave è pubblicata in /<chiave>.txt, nel manifest e fra gli upload", async () => {
  assert.match(INDEXNOW_KEY, /^[0-9a-f]{32}$/);
  assert.equal(await readText(`public/${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);
  const manifest: unknown = JSON.parse(await readText("site-assets.json"));
  assert.ok(Array.isArray(manifest) && manifest.includes(`${INDEXNOW_KEY}.txt`), "la chiave manca in site-assets.json");
  assert.ok((await readText(".vercelignore")).includes(`!/public/${INDEXNOW_KEY}.txt`), "la chiave manca in .vercelignore");
});

void test("indexnow: gli HTML cambiati diventano URL canonici, solo quelli della sitemap", async () => {
  assert.equal(pageUrl("public/index.html"), `${ORIGIN}/`);
  assert.equal(pageUrl("public/en/index.html"), `${ORIGIN}/en`);
  assert.equal(pageUrl("public/en/pensioni.html"), `${ORIGIN}/en/pensioni`);
  assert.equal(pageUrl("public/styles.css"), null);
  assert.equal(pageUrl("public/data/debt.json"), null);
  const sitemap = sitemapLocations(await readText("public/sitemap.xml"));
  assert.ok(sitemap.includes(`${ORIGIN}/pensioni`));
  assert.deepEqual(changedUrls(["public/pensioni.html", "public/404.html", "public/styles.css", "public/en/index.html"], sitemap), [
    `${ORIGIN}/pensioni`,
    `${ORIGIN}/en`
  ]);
  for (const page of sitemap)
    assert.ok(
      changedUrls(
        sitemap.map(
          url =>
            `public${url
              .slice(ORIGIN.length)
              .replace(/^\/$/, "/index")
              .replace(/^\/en$/, "/en/index")}.html`
        ),
        sitemap
      ).includes(page),
      page
    );
});

void test("indexnow: il corpo della segnalazione dichiara host, chiave e dove leggerla", () => {
  assert.deepEqual(payload([`${ORIGIN}/`]), {
    host: "www.comesiamomessi.it",
    key: INDEXNOW_KEY,
    keyLocation: `${ORIGIN}/${INDEXNOW_KEY}.txt`,
    urlList: [`${ORIGIN}/`]
  });
});

void test("indexnow: il deploy di prima è l'ultimo di produzione riuscito, più vecchio di questo", async () => {
  const asked: string[] = [];
  const fetchImpl = (input: string): Promise<Response> => {
    asked.push(input);
    if (input.includes("/statuses")) {
      const id = /deployments\/(\d+)\//.exec(input)?.[1];
      return Promise.resolve(Response.json([{ state: id === "20" ? "failure" : "success" }]));
    }
    return Promise.resolve(
      Response.json([
        { id: 40, sha: "nuovo" },
        { id: 30, sha: "questo" },
        { id: 20, sha: "fallito" },
        { id: 10, sha: "prima" }
      ])
    );
  };
  assert.equal(await previousProductionSha("o/r", 30, "t", fetchImpl), "prima");
  assert.ok(asked[0]?.includes("environment=Production"));
  assert.ok(!asked.some(url => url.includes("/deployments/40/")), "un deploy più recente non si guarda");
  assert.equal(await previousProductionSha("o/r", 5, "t", fetchImpl), null);
});

void test("indexnow: 200 e 202 sono riusciti, il resto è un errore", async () => {
  const answer = (status: number) => (): Promise<Response> => Promise.resolve(new Response("", { status }));
  assert.equal(await submit([`${ORIGIN}/`], answer(200)), 200);
  assert.equal(await submit([`${ORIGIN}/`], answer(202)), 202);
  await assert.rejects(submit([`${ORIGIN}/`], answer(403)), /HTTP 403/);
});
