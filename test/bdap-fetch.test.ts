import test from "node:test";
import assert from "node:assert/strict";
import {
  BDAP_FETCH_DEFAULTS,
  bodyExcerpt,
  csvBodyProblem,
  fetchBdapCsv,
  fetchBdapJson,
  mapLimit,
  parseBdapJson,
  retryDelayMs,
  type BdapFetchOptions,
  type BdapJson
} from "../scripts/bdap-fetch.ts";
import { OfficialHostError, SourceBodyError, SourceHttpError, SourceUnavailableError } from "../scripts/errors.ts";

// Nessuna rete e nessuna attesa: le risposte sono fissate qui e le attese vengono solo
// registrate. Il corpo di errore è la busta che CKAN usa per ogni fallimento (help, success,
// error), scritta con l'indentazione con cui BDAP stampa i suoi JSON: la prima riga del
// corpo è "{", che è quello che il parser CSV leggeva come intestazione ("Intestazione
// inattesa per il 2009: {", issue #14).
const CSV_URL = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/datastore/dump/07f10fda-ff7b-4020-9c1a-ae1d4a763c27.csv";
const CKAN_URL = "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action/package_search?rows=50&start=0";
const GOOD_CSV = 'ANNO;SALDO_NETTO;Descrizione\n2024;-1000;"Competitivita\'"\n';
const CKAN_ERROR_BODY = JSON.stringify(
  {
    help: "https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action/help_show?name=datastore_search",
    success: false,
    error: { __type: "Search Query Error", message: "Impossibile completare la ricerca" }
  },
  null,
  2
);
const CKAN_OK_BODY = JSON.stringify({ help: "…", success: true, result: { count: 1, results: [{ id: "a" }] } }, null, 2);
const HTML_BODY = "<!DOCTYPE html>\n<html><head><title>Servizio non disponibile</title></head><body>Riprovare più tardi</body></html>";

type Step = () => Response | Error;

interface StubbedNetwork {
  readonly options: BdapFetchOptions;
  readonly requested: string[];
  readonly waits: number[];
  readonly logs: string[];
}

// Una rete finta: ogni chiamata a fetch consuma un passo (l'ultimo si ripete). Un passo
// restituisce una Response oppure un Error, che fetch lancia come farebbe con la rete caduta.
function stubNetwork(steps: readonly Step[], extra: BdapFetchOptions = {}): StubbedNetwork {
  const requested: string[] = [];
  const waits: number[] = [];
  const logs: string[] = [];
  const fetchImpl: typeof fetch = input => {
    requested.push(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    const step = steps[Math.min(requested.length, steps.length) - 1];
    if (step === undefined) return Promise.reject(new Error("nessun passo per la richiesta"));
    const outcome = step();
    return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome);
  };
  const options: BdapFetchOptions = {
    fetchImpl,
    random: () => 0,
    sleep: milliseconds => {
      waits.push(milliseconds);
      return Promise.resolve();
    },
    log: message => {
      logs.push(message);
    },
    ...extra
  };
  return { options, requested, waits, logs };
}

// Il motivo per cui parseBdapJson ha rifiutato un corpo; un payload buono qui è un errore del test.
function problemOf(result: BdapJson): string {
  if (!("problem" in result)) throw new Error("atteso un corpo rifiutato, trovato un payload");
  return result.problem;
}

const respond =
  (body: string | Uint8Array<ArrayBuffer>, init: ResponseInit = {}): Step =>
  () =>
    new Response(body, { status: 200, ...init });
const fail =
  (error: Error): Step =>
  () =>
    error;

void test("csvBodyProblem riconosce le forme con cui BDAP risponde male", () => {
  assert.match(csvBodyProblem(CKAN_ERROR_BODY) ?? "", /JSON invece di un CSV.*success: false.*Search Query Error: Impossibile completare la ricerca/);
  assert.match(csvBodyProblem('{"error": "Too Many Requests"}') ?? "", /JSON invece di un CSV.*Too Many Requests/);
  assert.match(csvBodyProblem("[1, 2]") ?? "", /JSON invece di un CSV/);
  assert.match(csvBodyProblem("{ troncato") ?? "", /JSON invece di un CSV/, "un JSON troncato non è un CSV neanche se non si legge");
  assert.match(csvBodyProblem(HTML_BODY) ?? "", /HTML o XML/);
  assert.match(csvBodyProblem('<?xml version="1.0"?><Error/>') ?? "", /HTML o XML/);
  assert.match(csvBodyProblem("") ?? "", /vuoto/);
  assert.match(csvBodyProblem(" \r\n\t ") ?? "", /vuoto/);
  assert.match(csvBodyProblem(String.fromCharCode(0xfeff) + CKAN_ERROR_BODY) ?? "", /JSON invece di un CSV/, "il BOM davanti non nasconde il JSON");
});

void test("csvBodyProblem lascia passare i CSV veri, anche con BOM, virgolette e graffe più avanti", () => {
  assert.equal(csvBodyProblem(GOOD_CSV), null);
  assert.equal(csvBodyProblem(String.fromCharCode(0xfeff) + GOOD_CSV), null);
  assert.equal(csvBodyProblem('"Anno di Interesse";"Territorio";"Tipo Misura";"Importo"\n"2023";"ABRUZZO";"x";"1"'), null);
  assert.equal(csvBodyProblem("Esercizio Finanziario;Codice Titolo\n2024;{1}\n"), null);
});

void test("parseBdapJson distingue la busta d'errore di CKAN da un payload buono", () => {
  const good = parseBdapJson(CKAN_OK_BODY);
  assert.ok("payload" in good);
  assert.deepEqual(good.payload, { help: "…", success: true, result: { count: 1, results: [{ id: "a" }] } });

  const failure = parseBdapJson(CKAN_ERROR_BODY);
  assert.ok("problem" in failure);
  assert.match(failure.problem, /success: false \(Search Query Error: Impossibile completare la ricerca\)/);

  const odata = parseBdapJson('{"d":{"results":[]}}');
  assert.ok("payload" in odata, "l'OData non ha success né error");
  assert.ok("payload" in parseBdapJson("[]"), "un elenco è un payload");
  assert.ok("payload" in parseBdapJson('{"error": null, "success": true}'), "error vuoto non è un errore");

  assert.match(problemOf(parseBdapJson('{"error": {"code": 429}}')), /errore/);
  assert.match(problemOf(parseBdapJson(HTML_BODY)), /non è un JSON valido/);
  assert.match(problemOf(parseBdapJson("  ")), /vuoto/);
});

void test("bodyExcerpt tiene le prime 200 lettere su una riga", () => {
  assert.equal(bodyExcerpt('{\n  "success": false\n}'), '{ "success": false }');
  const long = bodyExcerpt("x".repeat(500));
  assert.equal(long.length, 201);
  assert.ok(long.endsWith("…"));
});

void test("retryDelayMs raddoppia a ogni tentativo, si ferma al massimo e sposta al più del 25%", () => {
  const delays = { baseDelayMs: BDAP_FETCH_DEFAULTS.baseDelayMs, maxDelayMs: BDAP_FETCH_DEFAULTS.maxDelayMs };
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7].map(attempt => retryDelayMs(attempt, delays, () => 0)),
    [2000, 4000, 8000, 16000, 32000, 60000, 60000]
  );
  assert.equal(
    retryDelayMs(1, delays, () => 1),
    2500
  );
  assert.equal(
    retryDelayMs(3, delays, () => 0.5),
    9000
  );
});

void test("fetchBdapCsv ritenta un 200 con la busta d'errore di CKAN e poi restituisce il CSV", async () => {
  const network = stubNetwork([
    respond(CKAN_ERROR_BODY, { headers: { "content-type": "application/json;charset=UTF-8" } }),
    respond(GOOD_CSV, { headers: { "content-type": "text/csv" } })
  ]);
  assert.equal(await fetchBdapCsv(CSV_URL, network.options), GOOD_CSV);
  assert.equal(network.requested.length, 2);
  assert.deepEqual(network.waits, [2000]);
  assert.equal(network.logs.length, 1);
  assert.match(network.logs[0] ?? "", /JSON invece di un CSV.*success: false.*tentativo 1 di 5.*riprovo fra 2 s/);
  assert.ok((network.logs[0] ?? "").includes(CSV_URL), "il log dice quale risorsa ha risposto male");
});

void test("fetchBdapCsv ritenta anche una pagina HTML e un corpo vuoto con stato 200", async () => {
  const network = stubNetwork([respond(HTML_BODY, { headers: { "content-type": "text/html" } }), respond(""), respond(GOOD_CSV)]);
  assert.equal(await fetchBdapCsv(CSV_URL, network.options), GOOD_CSV);
  assert.deepEqual(network.waits, [2000, 4000]);
});

void test("fetchBdapCsv, finiti i tentativi, fallisce con indirizzo, numero di tentativi e inizio del corpo", async () => {
  const network = stubNetwork([respond(CKAN_ERROR_BODY)], { maxAttempts: 3 });
  await assert.rejects(fetchBdapCsv(CSV_URL, network.options), (error: unknown) => {
    assert.ok(error instanceof SourceUnavailableError);
    assert.equal(error.url, CSV_URL);
    assert.equal(error.attempts, 3);
    assert.ok(error.message.includes(CSV_URL), "il messaggio dice l'indirizzo");
    assert.match(error.message, /dopo 3 tentativi/);
    assert.match(error.message, /success: false/);
    assert.ok(error.message.includes('{ "help": "https://bdap-opendata.rgs.mef.gov.it'), "il messaggio riporta l'inizio del corpo");
    const cause = error.cause;
    assert.ok(cause instanceof SourceBodyError);
    assert.ok(cause.excerpt.startsWith('{ "help"'));
    assert.ok(cause.excerpt.length <= 201);
    return true;
  });
  assert.equal(network.requested.length, 3);
  assert.deepEqual(network.waits, [2000, 4000], "si attende fra un tentativo e l'altro, non dopo l'ultimo");
});

void test("fetchBdapCsv ritenta gli stati non definitivi e si ferma subito su 404, 410, 400 e 401", async () => {
  const recovered = stubNetwork([respond("Servizio non disponibile", { status: 503 }), respond("", { status: 429 }), respond(GOOD_CSV)]);
  assert.equal(await fetchBdapCsv(CSV_URL, recovered.options), GOOD_CSV);
  assert.deepEqual(recovered.waits, [2000, 4000]);

  for (const status of [400, 401, 404, 410]) {
    const gone = stubNetwork([respond("non c'è", { status })]);
    await assert.rejects(fetchBdapCsv(CSV_URL, gone.options), (error: unknown) => {
      assert.ok(error instanceof SourceUnavailableError);
      assert.equal(error.attempts, 1);
      assert.ok(error.cause instanceof SourceHttpError);
      assert.equal(error.cause.status, status);
      assert.match(error.message, new RegExp(`HTTP ${status}`));
      return true;
    });
    assert.equal(gone.requested.length, 1, `lo stato ${status} non si ritenta`);
    assert.deepEqual(gone.waits, []);
  }
});

void test("fetchBdapCsv ritenta la rete caduta e il timeout", async () => {
  const network = stubNetwork([
    fail(new TypeError("fetch failed", { cause: new Error("read ECONNRESET") })),
    fail(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
    fail(new DOMException("This operation was aborted", "AbortError")),
    respond(GOOD_CSV)
  ]);
  assert.equal(await fetchBdapCsv(CSV_URL, network.options), GOOD_CSV);
  assert.deepEqual(network.waits, [2000, 4000, 8000]);
  assert.match(network.logs[0] ?? "", /fetch failed \(read ECONNRESET\)/);
});

void test("fetchBdapCsv non ritenta un errore che non è di rete e lo rilancia con l'indirizzo", async () => {
  const network = stubNetwork([fail(new RangeError("bug nel chiamante"))]);
  await assert.rejects(fetchBdapCsv(CSV_URL, network.options), (error: unknown) => {
    assert.ok(error instanceof SourceUnavailableError);
    assert.ok(error.cause instanceof RangeError);
    return true;
  });
  assert.equal(network.requested.length, 1);
});

void test("fetchBdapCsv decodifica windows-1252 e rifiuta ogni indirizzo fuori da BDAP prima di chiamare la rete", async () => {
  const latin1 = Uint8Array.from([...Buffer.from("Competitivit\xe0;Importo\n", "latin1")]);
  const network = stubNetwork([respond(latin1)]);
  assert.equal(await fetchBdapCsv(CSV_URL, network.options), "Competitività;Importo\n");

  for (const address of [
    "https://evil.test/x.csv",
    "https://rgs.mef.gov.it.evil.test/x.csv",
    "http://bdap-opendata.rgs.mef.gov.it/x.csv",
    "https://bdap-opendata.rgs.mef.gov.it:8443/x.csv",
    "https://utente:segreto@bdap-opendata.rgs.mef.gov.it/x.csv"
  ]) {
    const refused = stubNetwork([respond(GOOD_CSV)]);
    await assert.rejects(fetchBdapCsv(address, refused.options), OfficialHostError, address);
    await assert.rejects(fetchBdapJson(address, refused.options), OfficialHostError, address);
    assert.deepEqual(refused.requested, [], `nessuna richiesta verso ${address}`);
  }
});

void test("fetchBdapJson ritenta success: false, una pagina HTML e un JSON troncato, poi restituisce il payload", async () => {
  const network = stubNetwork([respond(CKAN_ERROR_BODY), respond(HTML_BODY), respond('{"success": tr'), respond(CKAN_OK_BODY)]);
  assert.deepEqual(await fetchBdapJson(CKAN_URL, network.options), { help: "…", success: true, result: { count: 1, results: [{ id: "a" }] } });
  assert.deepEqual(network.waits, [2000, 4000, 8000]);
  assert.match(network.logs[0] ?? "", /success: false \(Search Query Error/);
  assert.match(network.logs[1] ?? "", /non è un JSON valido/);
});

void test("fetchBdapJson, finiti i tentativi, dice l'indirizzo e l'errore che CKAN ha scritto", async () => {
  const network = stubNetwork([respond(CKAN_ERROR_BODY)], { maxAttempts: 2 });
  await assert.rejects(fetchBdapJson(CKAN_URL, network.options), (error: unknown) => {
    assert.ok(error instanceof SourceUnavailableError);
    assert.ok(error.message.includes(CKAN_URL));
    assert.match(error.message, /Search Query Error: Impossibile completare la ricerca/);
    return true;
  });
});

void test("fetchBdapJson lascia a chi legge il controllo della forma: un JSON valido ma diverso passa", async () => {
  const network = stubNetwork([respond('{"d":{"results":[{"row_id":1}]}}')]);
  assert.deepEqual(await fetchBdapJson(CKAN_URL, network.options), { d: { results: [{ row_id: 1 }] } });
  assert.equal(network.requested.length, 1);
});

void test("con redirect manual un 302 ferma il download senza ritentare né seguire", async () => {
  const network = stubNetwork([respond("", { status: 302, headers: { location: "https://evil.test/file.csv" } })], { redirect: "manual" });
  await assert.rejects(fetchBdapCsv(CSV_URL, network.options), (error: unknown) => {
    assert.ok(error instanceof SourceUnavailableError);
    assert.ok(error.cause instanceof SourceHttpError);
    assert.equal(error.cause.status, 302);
    return true;
  });
  assert.equal(network.requested.length, 1);
});

void test("mapLimit tiene i risultati in ordine e non supera il limite di richieste insieme", async () => {
  let running = 0;
  let peak = 0;
  const results = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async item => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise<void>(resolve => {
      setTimeout(resolve, 5);
    });
    running -= 1;
    return item * 10;
  });
  assert.deepEqual(results, [10, 20, 30, 40, 50, 60, 70]);
  assert.equal(peak, 3);
});

void test("mapLimit, al primo errore, non fa partire altri elementi", async () => {
  const started: number[] = [];
  await assert.rejects(
    mapLimit([1, 2, 3, 4, 5, 6, 7, 8], 2, async item => {
      started.push(item);
      await new Promise<void>(resolve => {
        setTimeout(resolve, 5);
      });
      if (item === 2) throw new Error("pagina 2 non riuscita");
      return item;
    }),
    /pagina 2 non riuscita/
  );
  await new Promise<void>(resolve => {
    setTimeout(resolve, 40);
  });
  assert.ok(started.length < 8, `dopo l'errore non devono partire altri scaricamenti (partiti: ${started.join(",")})`);
  assert.ok(!started.includes(8));
});
