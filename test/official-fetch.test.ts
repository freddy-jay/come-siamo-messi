import test from "node:test";
import assert from "node:assert/strict";
import { OfficialHostError, SourceHttpError } from "../scripts/errors.ts";
import { fetchOfficialBody, readText } from "../scripts/official-fetch.ts";
import { must } from "../src/site/errors.ts";
import { fetchEurostatCsv } from "../scripts/sync-households.ts";
import { fetchFinanceText, SOURCES } from "../scripts/sync-income.ts";
import { fetchOfficial } from "../scripts/sync-wealth.ts";

// Nessuna rete: ogni chiamata a fetch consuma una risposta fissata qui (l'ultima si ripete) e
// registra l'indirizzo chiesto e il valore di redirect che lo script le ha passato.
const EUROSTAT_URL = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/ilc_di12/A.GINI_HND.IT?format=SDMX-CSV";
const BANKITALIA_URL = "https://www.bancaditalia.it/statistiche/tematiche/conti-patrimoniali/conti-distributivi/index.html";
const EUROSTAT_HOST = /(^|\.)ec\.europa\.eu$/i;
const GOOD_CSV = "DATAFLOW,TIME_PERIOD,OBS_VALUE\nESTAT:ILC_DI12(1.0),2024,29.6\n";

interface StubbedFetch {
  readonly fetchImpl: typeof fetch;
  readonly requested: string[];
  readonly redirects: (RequestRedirect | undefined)[];
}

function stubFetch(responses: readonly (() => Response)[]): StubbedFetch {
  const requested: string[] = [];
  const redirects: (RequestRedirect | undefined)[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    requested.push(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    redirects.push(init?.redirect);
    const next = responses[Math.min(requested.length, responses.length) - 1];
    return next === undefined ? Promise.reject(new Error("nessuna risposta per la richiesta")) : Promise.resolve(next());
  };
  return { fetchImpl, requested, redirects };
}

const redirectTo =
  (location: string, status = 302) =>
  (): Response =>
    new Response("", { status, headers: { location } });
const ok = (body: string) => (): Response => new Response(body, { status: 200 });

// Una risposta arrivata dopo un reindirizzamento seguito da fetch: l'indirizzo d'arrivo sta in
// url, che una Response costruita a mano lascia vuoto.
class MovedResponse extends Response {
  readonly #arrival: string;
  constructor(body: string, arrival: string) {
    super(body, { status: 200 });
    this.#arrival = arrival;
  }
  override get url(): string {
    return this.#arrival;
  }
}

function isOffHost(error: unknown): boolean {
  assert.ok(error instanceof OfficialHostError, String(error));
  assert.match(error.url, /evil\.test/);
  return true;
}

void test("un redirect verso un host non ufficiale ferma il download, senza seguirlo né ritentare", async () => {
  const network = stubFetch([redirectTo("https://evil.test/file.csv"), ok(GOOD_CSV)]);
  await assert.rejects(fetchOfficialBody(EUROSTAT_URL, readText, { host: EUROSTAT_HOST, timeoutMs: 1_000, fetchImpl: network.fetchImpl }), isOffHost);
  assert.deepEqual(network.requested, [EUROSTAT_URL]);
  assert.deepEqual(network.redirects, ["manual"], "fetch non deve seguire da sé i reindirizzamenti");
});

void test("un redirect che scende da HTTPS a HTTP sullo stesso host si rifiuta", async () => {
  const network = stubFetch([redirectTo("http://ec.europa.eu/eurostat/file.csv", 301)]);
  await assert.rejects(fetchOfficialBody(EUROSTAT_URL, readText, { host: EUROSTAT_HOST, timeoutMs: 1_000, fetchImpl: network.fetchImpl }), OfficialHostError);
  assert.equal(network.requested.length, 1);
});

void test("un redirect sullo stesso host ufficiale si segue e il corpo arriva", async () => {
  const network = stubFetch([redirectTo("/eurostat/api/dissemination/sdmx/2.1/data/moved?format=SDMX-CSV", 308), ok(GOOD_CSV)]);
  assert.equal(await fetchOfficialBody(EUROSTAT_URL, readText, { host: EUROSTAT_HOST, timeoutMs: 1_000, fetchImpl: network.fetchImpl }), GOOD_CSV);
  assert.deepEqual(network.requested, [EUROSTAT_URL, "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/moved?format=SDMX-CSV"]);
});

void test("una risposta che fetch ha portato su un altro host si rifiuta anche senza 3xx", async () => {
  const network = stubFetch([() => new MovedResponse(GOOD_CSV, "https://evil.test/file.csv")]);
  await assert.rejects(fetchOfficialBody(EUROSTAT_URL, readText, { host: EUROSTAT_HOST, timeoutMs: 1_000, fetchImpl: network.fetchImpl }), isOffHost);
  assert.equal(network.requested.length, 1);
});

void test("uno stato HTTP d'errore si ritenta e alla fine resta un SourceHttpError", async () => {
  const waits: number[] = [];
  const network = stubFetch([() => new Response("Service Unavailable", { status: 503 })]);
  const sleep = (milliseconds: number): Promise<void> => {
    waits.push(milliseconds);
    return Promise.resolve();
  };
  await assert.rejects(
    fetchOfficialBody(EUROSTAT_URL, readText, { host: EUROSTAT_HOST, timeoutMs: 1_000, fetchImpl: network.fetchImpl, sleep }),
    (error: unknown) => {
      assert.ok(error instanceof SourceHttpError);
      assert.equal(error.status, 503);
      return true;
    }
  );
  assert.equal(network.requested.length, 3);
  assert.deepEqual(waits, [800, 1_600]);
});

void test("famiglie, pensioni e debito: il CSV Eurostat non arriva da un redirect fuori da ec.europa.eu", async () => {
  const network = stubFetch([redirectTo("https://evil.test/data.csv")]);
  await assert.rejects(fetchEurostatCsv(EUROSTAT_URL, network.fetchImpl), isOffHost);
  assert.equal(network.requested.length, 1);
});

void test("ricchezza: la pagina della Banca d'Italia non arriva da un redirect fuori da bancaditalia.it", async () => {
  const network = stubFetch([redirectTo("https://evil.test/index.html")]);
  await assert.rejects(fetchOfficial(BANKITALIA_URL, readText, network.fetchImpl), isOffHost);
  const moved = stubFetch([() => new MovedResponse("<html></html>", "https://evil.test/index.html")]);
  await assert.rejects(fetchOfficial(BANKITALIA_URL, readText, moved.fetchImpl), isOffHost);
});

void test("redditi: il CSV del Dipartimento delle Finanze non arriva da un redirect fuori da finanze.gov.it", async () => {
  const network = stubFetch([redirectTo("https://evil.test/redditi.csv")]);
  await assert.rejects(fetchFinanceText(SOURCES.distribution, network.fetchImpl), isOffHost);
  assert.deepEqual(network.redirects, ["manual"]);
});

void test("con jsonBody la richiesta è una POST in JSON, con lo stesso controllo dell'host", async () => {
  const sent: (RequestInit | undefined)[] = [];
  const fetchImpl: typeof fetch = (_input, init) => {
    sent.push(init);
    return Promise.resolve(new Response("{}", { status: 200 }));
  };
  const options = { host: /(^|\.)bancaditalia\.it$/i, timeoutMs: 1000, jsonBody: '{"a":1}', fetchImpl };
  assert.equal(await fetchOfficialBody("https://statistiche.bancaditalia.it/api", readText, options), "{}");
  const init = must(sent[0], "la richiesta inviata");
  assert.equal(init.method, "POST");
  assert.equal(init.body, '{"a":1}');
  assert.equal(new Headers(init.headers).get("content-type"), "application/json");
  await assert.rejects(fetchOfficialBody("https://evil.test/api", readText, options), OfficialHostError);
  assert.equal(sent.length, 1);
});
