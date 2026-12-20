import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { test } from "node:test";
import { pagePath, parseRows, parseServiceAccount, periods, pickSite, queryLines, report, signedAssertion, totals } from "../scripts/search-demand.ts";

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
