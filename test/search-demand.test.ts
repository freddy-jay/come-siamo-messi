import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { test } from "node:test";
import { bingDay, parseStats, parseTraffic, pickBingSite } from "../scripts/bing-webmaster.ts";
import {
  bingReport,
  pagePath,
  parseRows,
  parseServiceAccount,
  periods,
  pickSite,
  queryLines,
  report,
  signedAssertion,
  totals
} from "../scripts/search-demand.ts";

void test("search-demand: la chiave dell'account di servizio si legge e firma un JWT RS256 verificabile", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const account = parseServiceAccount(JSON.stringify({ client_email: "lettore@esempio.iam.gserviceaccount.com", private_key: pem }));
  const jwt = signedAssertion(account, 1_700_000_000);
  const [header, claims, signature] = jwt.split(".");
  assert.ok(header !== undefined && claims !== undefined && signature !== undefined);
  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${header}.${claims}`);
  assert.ok(verifier.verify(publicKey, Buffer.from(signature, "base64url")));
  const payload: unknown = JSON.parse(Buffer.from(claims, "base64url").toString());
  assert.deepEqual(payload, {
    iss: "lettore@esempio.iam.gserviceaccount.com",
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: 1_700_000_000,
    exp: 1_700_003_600
  });
  const encoded = Buffer.from(JSON.stringify({ client_email: "lettore@esempio.iam.gserviceaccount.com", private_key: pem })).toString("base64");
  assert.equal(parseServiceAccount(encoded).clientEmail, "lettore@esempio.iam.gserviceaccount.com");
  assert.throws(() => parseServiceAccount(undefined), /Manca GSC_SERVICE_ACCOUNT_JSON/);
  assert.throws(() => parseServiceAccount("{}"), /client_email/);
});

void test("search-demand: la proprietà di dominio vince sul prefisso URL", () => {
  assert.equal(pickSite(["https://www.comesiamomessi.it/", "sc-domain:comesiamomessi.it"]), "sc-domain:comesiamomessi.it");
  assert.equal(pickSite(["https://www.comesiamomessi.it/"]), "https://www.comesiamomessi.it/");
  assert.throws(() => pickSite(["https://altro.it/"]), /non vede la proprietà/);
});

void test("search-demand: due periodi contigui della stessa lunghezza, tre giorni prima di oggi", () => {
  assert.deepEqual(periods(new Date("2026-12-21T06:00:00Z"), 28), {
    current: { start: "2026-11-21", end: "2026-12-18" },
    previous: { start: "2026-10-24", end: "2026-11-20" }
  });
});

void test("search-demand: righe, totali pesati e resoconto", () => {
  const rows = parseRows({
    rows: [
      { keys: ["debito pubblico italia", "https://www.comesiamomessi.it/debito-pubblico"], clicks: 3, impressions: 100, ctr: 0.03, position: 8 },
      { keys: ["debito pubblico italia", "https://www.comesiamomessi.it/"], clicks: 0, impressions: 20, ctr: 0, position: 20 },
      { keys: ["pensioni pil"], clicks: 1 }
    ]
  });
  assert.equal(rows.length, 2);
  assert.deepEqual(totals(rows), { clicks: 3, impressions: 120, position: 10 });
  assert.equal(pagePath("https://www.comesiamomessi.it/en/pensioni#peso"), "/en/pensioni#peso");
  const [line] = queryLines(rows, []);
  assert.equal(line?.page, "/debito-pubblico");
  const span = periods(new Date("2026-12-21T06:00:00Z"), 28);
  const text = report("sc-domain:comesiamomessi.it", span, rows, []);
  assert.match(text, /## Quasi in prima pagina/);
  const odd = report("sc-domain:comesiamomessi.it", span, [{ query: "a|b\\c", page: "/", clicks: 0, impressions: 20, position: 1 }], []);
  assert.ok(odd.includes("| a\\|b\\\\c |"));
  // Le righe per pagina contano anche i clic delle ricerche anonimizzate: i totali vengono da lì.
  const byPage = parseRows({ rows: [{ keys: ["https://www.comesiamomessi.it/ricchezza"], clicks: 40, impressions: 900, position: 6 }] }, false);
  assert.deepEqual(byPage, [{ query: "", page: "https://www.comesiamomessi.it/ricchezza", clicks: 40, impressions: 900, position: 6 }]);
  const full = report("sc-domain:comesiamomessi.it", span, rows, [], byPage, []);
  assert.match(full, /\| Clic \| 40 \| 0 \| nuova \|/);
  assert.match(full, /3 clic su 40/);
  assert.match(text, /\| debito pubblico italia \| \/debito-pubblico \| 120 \| 3 \| 2,5% \| 10,0 \|/);
});

void test("search-demand: Bing, date /Date(ms)/, righe per settimana e totali per giorno", () => {
  assert.equal(bingDay("/Date(1794528000000)/"), "2026-11-13");
  assert.equal(bingDay("/Date(1794528000000-0800)/"), "2026-11-13");
  assert.equal(bingDay("2026-11-13"), null);
  const queries = parseStats(
    {
      d: [
        { Query: "bilancio dello stato", Clicks: 1, Impressions: 4, AvgImpressionPosition: 6, AvgClickPosition: 5, Date: "/Date(1796947200000)/" },
        { Query: "rotta", Clicks: "1", Impressions: 4, AvgImpressionPosition: 6, Date: "/Date(1796947200000)/" }
      ]
    },
    "query",
    "GetQueryStats"
  );
  assert.deepEqual(queries, [{ query: "bilancio dello stato", page: "", clicks: 1, impressions: 4, position: 6, day: "2026-12-11" }]);
  assert.deepEqual(parseTraffic({ d: [{ Clicks: 0, Impressions: 3, Date: "/Date(1794355200000)/" }] }), [{ day: "2026-11-11", clicks: 0, impressions: 3 }]);
  assert.throws(() => parseTraffic({ error: "x" }), /manca l'elenco/);
  assert.equal(
    pickBingSite({
      d: [
        { Url: "https://altro.it/", IsVerified: true },
        { Url: "https://comesiamomessi.it/", IsVerified: true }
      ]
    }),
    "https://comesiamomessi.it/"
  );
  assert.throws(() => pickBingSite({ d: [{ Url: "https://comesiamomessi.it/", IsVerified: false }] }), /verificato/);
});

void test("search-demand: la sezione Bing conta solo le settimane e i giorni dentro ciascun periodo", () => {
  const span = { current: { start: "2026-12-01", end: "2026-12-28" }, previous: { start: "2026-11-03", end: "2026-11-30" } };
  const text = bingReport(
    {
      site: "https://comesiamomessi.it/",
      days: [
        { day: "2026-12-02", clicks: 2, impressions: 40 },
        { day: "2026-11-10", clicks: 0, impressions: 10 },
        { day: "2026-10-01", clicks: 9, impressions: 900 }
      ],
      pages: [
        { query: "", page: "https://www.comesiamomessi.it/", clicks: 2, impressions: 40, position: 5, day: "2026-12-04" },
        { query: "", page: "https://www.comesiamomessi.it/", clicks: 0, impressions: 10, position: 3, day: "2026-11-13" }
      ],
      queries: [
        { query: "bilancio dello stato", page: "", clicks: 1, impressions: 8, position: 6, day: "2026-12-04" },
        { query: "bilancio dello stato", page: "", clicks: 0, impressions: 2, position: 7, day: "2026-11-13" }
      ]
    },
    span
  );
  assert.match(text, /\| Clic \| 2 \| 0 \| nuova \|/);
  assert.match(text, /\| Impressioni \| 40 \| 10 \| \+30 \|/);
  assert.match(text, /\| \/ \| 2 \| 0 \| 40 \| 5,0% \| 5,0 \|/);
  assert.match(text, /\| bilancio dello stato \| 8 \| 2 \| 1 \| 12,5% \| 6,0 \|/);
});
