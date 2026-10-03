import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BDAP_FETCH_DEFAULTS,
  bodyExcerpt,
  cancelOnFailure,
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

void test("senza opzioni un 302 ferma il download: fetch riceve redirect manual e non segue", async () => {
  const seen: (RequestRedirect | undefined)[] = [];
  const network = stubNetwork([respond("", { status: 302, headers: { location: "https://evil.test/file.csv" } })]);
  const stub = network.options.fetchImpl;
  assert.ok(stub !== undefined);
  const fetchImpl: typeof fetch = (input, init) => {
    seen.push(init?.redirect);
    return stub(input, init);
  };
  await assert.rejects(fetchBdapCsv(CSV_URL, { ...network.options, fetchImpl }), (error: unknown) => {
    assert.ok(error instanceof SourceUnavailableError);
    assert.ok(error.cause instanceof SourceHttpError);
    assert.equal(error.cause.status, 302);
    return true;
  });
  assert.deepEqual(seen, ["manual"]);
  assert.equal(network.requested.length, 1);
});

// Una risposta arrivata dopo un reindirizzamento seguito: fetch la restituisce con l'indirizzo
// d'arrivo in url, che una Response costruita a mano lascia vuoto.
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

void test("con redirect follow una risposta arrivata da un host non ufficiale si rifiuta, senza ritentare", async () => {
  const network = stubNetwork([() => new MovedResponse(GOOD_CSV, "https://evil.test/file.csv")], { redirect: "follow" });
  await assert.rejects(fetchBdapCsv(CSV_URL, network.options), (error: unknown) => {
    assert.ok(error instanceof OfficialHostError, String(error));
    assert.match(error.message, /evil\.test/);
    return true;
  });
  assert.equal(network.requested.length, 1);
  assert.deepEqual(network.waits, []);
});

void test("con redirect follow una risposta arrivata sullo stesso host ufficiale passa", async () => {
  const network = stubNetwork([() => new MovedResponse(GOOD_CSV, `${CSV_URL}?moved=1`)], { redirect: "follow" });
  assert.equal(await fetchBdapCsv(CSV_URL, network.options), GOOD_CSV);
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

// Download in parallelo verso un BDAP finto. "manca" risponde 404 dopo una breve pausa (non si
// ritenta), "lento-*" risponde 503 (si ritenta, e fra i tentativi c'è un'attesa), "appeso-*" non
// risponde finché la richiesta non viene annullata. Senza lo stop dei fratelli le attese e le
// richieste appese durerebbero minuti: per questo questi test hanno un tetto di 10 secondi, che
// li fa fallire invece di restare sospesi.
const DUMP = (name: string): string => `https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/datastore/dump/${name}.csv`;

function parallelNetwork(): { readonly fetchImpl: typeof fetch; readonly requested: string[] } {
  const requested: string[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const address = input instanceof URL ? input.href : typeof input === "string" ? input : input.url;
    requested.push(address);
    if (address.includes("appeso")) {
      return new Promise<Response>((_resolve, reject) => {
        const interrupted = (): void => {
          reject(new DOMException("richiesta annullata", "AbortError"));
        };
        if (init?.signal?.aborted === true) interrupted();
        init?.signal?.addEventListener("abort", interrupted, { once: true });
      });
    }
    if (address.includes("manca")) {
      return new Promise<Response>(resolve => {
        setTimeout(() => {
          resolve(new Response("non c'è", { status: 404 }));
        }, 30);
      });
    }
    return Promise.resolve(new Response("Servizio non disponibile", { status: 503 }));
  };
  return { fetchImpl, requested };
}

const SLOW_RETRIES = { baseDelayMs: 600_000, maxDelayMs: 600_000, timeoutMs: 600_000, random: () => 0, log: () => undefined } as const;

function abortReasons(settled: readonly PromiseSettledResult<string>[]): string[] {
  return settled.map(result => {
    if (result.status === "fulfilled") return "riuscito";
    const reason: unknown = result.reason;
    return reason instanceof Error ? reason.name : "altro";
  });
}

void test("mapLimit, al primo errore, ferma anche i download già partiti: attese e richieste in corso finiscono subito", { timeout: 10_000 }, async () => {
  const network = parallelNetwork();
  const downloads: Promise<string>[] = [];
  const started = Date.now();
  await assert.rejects(
    mapLimit(["lento-1", "lento-2", "appeso-1", "manca"], 4, (name, _index, signal) => {
      const download = fetchBdapCsv(DUMP(name), { fetchImpl: network.fetchImpl, signal, ...SLOW_RETRIES });
      downloads.push(download);
      return download;
    }),
    (error: unknown) => error instanceof SourceUnavailableError && error.url.includes("manca") && error.attempts === 1
  );
  assert.ok(Date.now() - started < 5_000, "mapLimit si chiude subito, non dopo dieci minuti di attesa dei fratelli");
  const settled = await Promise.allSettled(downloads);
  assert.ok(Date.now() - started < 5_000, "anche i fratelli si chiudono subito");
  assert.deepEqual(
    abortReasons(settled),
    ["AbortError", "AbortError", "AbortError", "SourceUnavailableError"],
    "i fratelli finiscono interrotti, senza involucro di errore"
  );
  assert.equal(network.requested.length, 4, "una richiesta per elemento: nessun tentativo in più dopo l'errore");
});

void test("cancelOnFailure ferma i fratelli di un Promise.all al primo errore", { timeout: 10_000 }, async () => {
  const network = parallelNetwork();
  const siblings: Promise<string>[] = [];
  const started = Date.now();
  await assert.rejects(
    cancelOnFailure(signal => {
      const options = { fetchImpl: network.fetchImpl, signal, ...SLOW_RETRIES };
      siblings.push(fetchBdapCsv(DUMP("appeso-1"), options), fetchBdapCsv(DUMP("lento-1"), options));
      return Promise.all([...siblings, fetchBdapCsv(DUMP("manca"), options)]);
    }),
    (error: unknown) => error instanceof SourceUnavailableError && error.url.includes("manca")
  );
  assert.deepEqual(abortReasons(await Promise.allSettled(siblings)), ["AbortError", "AbortError"]);
  assert.ok(Date.now() - started < 5_000);
  assert.equal(network.requested.length, 3, "nessun secondo tentativo dei fratelli");
});

void test("cancelOnFailure si ferma anche quando scatta il segnale del gruppo sopra, e da solo non scatta", async () => {
  const parent = new AbortController();
  const seen = await cancelOnFailure(signal => {
    parent.abort();
    return Promise.resolve(signal.aborted);
  }, parent.signal);
  assert.equal(seen, true);
  assert.equal(await cancelOnFailure(signal => Promise.resolve(signal.aborted)), false);
});

void test("un download con il segnale già scattato non manda nessuna richiesta né ritenta", async () => {
  const network = stubNetwork([respond(GOOD_CSV)], { signal: AbortSignal.abort() });
  await assert.rejects(fetchBdapCsv(CSV_URL, network.options), (error: unknown) => error instanceof DOMException && error.name === "AbortError");
  assert.deepEqual(network.requested, []);
  assert.deepEqual(network.waits, []);
});

void test("con un segnale di chi chiama il timeout di ogni tentativo vale ancora", { timeout: 10_000 }, async () => {
  const requested: string[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    requested.push(input instanceof URL ? input.href : typeof input === "string" ? input : input.url);
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => {
          reject(init.signal?.reason instanceof Error ? init.signal.reason : new Error("segnale scattato"));
        },
        { once: true }
      );
    });
  };
  await assert.rejects(
    fetchBdapCsv(CSV_URL, { fetchImpl, signal: new AbortController().signal, timeoutMs: 20, maxAttempts: 2, baseDelayMs: 0, log: () => undefined }),
    (error: unknown) => error instanceof SourceUnavailableError && error.attempts === 2 && /timeout/i.test(error.message)
  );
  assert.equal(requested.length, 2, "il timeout ha fatto ritentare: il segnale di chi chiama non lo sostituisce");
});

void test("uno stato HTTP d'errore porta nell'errore l'inizio del corpo e rilascia il resto", { timeout: 10_000 }, async () => {
  let released = false;
  const endless: Step = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.enqueue(new TextEncoder().encode("Servizio non disponibile. ".repeat(20)));
        },
        cancel() {
          released = true;
        }
      }),
      { status: 503 }
    );
  const network = stubNetwork([endless], { maxAttempts: 1 });
  await assert.rejects(fetchBdapCsv(CSV_URL, network.options), (error: unknown) => {
    assert.ok(error instanceof SourceUnavailableError);
    assert.match(error.message, /HTTP 503; inizio del corpo: Servizio non disponibile\./);
    const cause = error.cause;
    assert.ok(cause instanceof SourceHttpError);
    assert.equal(cause.status, 503);
    assert.ok(cause.excerpt.startsWith("Servizio non disponibile."));
    assert.ok(cause.excerpt.length <= 201, `l'estratto è di al più 200 caratteri: ${cause.excerpt.length}`);
    assert.ok(cause.message.includes(`HTTP 503 da ${CSV_URL}. Inizio del corpo: Servizio non disponibile`));
    return true;
  });
  assert.ok(released, "il corpo della risposta d'errore è stato rilasciato senza scaricarlo per intero");
});

void test("un tentativo ripetuto dopo uno stato d'errore dice nel log che cosa ha risposto BDAP", async () => {
  const network = stubNetwork([respond("Bad gateway: il proxy non raggiunge il server", { status: 502 }), respond(GOOD_CSV)]);
  assert.equal(await fetchBdapCsv(CSV_URL, network.options), GOOD_CSV);
  assert.match(network.logs[0] ?? "", /HTTP 502; inizio del corpo: Bad gateway: il proxy non raggiunge il server \(tentativo 1 di 5/);
});

void test("uno stato d'errore senza corpo resta 'HTTP nnn da indirizzo', senza un estratto vuoto", async () => {
  const network = stubNetwork([respond("", { status: 404 })]);
  await assert.rejects(fetchBdapCsv(CSV_URL, network.options), (error: unknown) => {
    assert.ok(error instanceof SourceUnavailableError);
    assert.ok(error.cause instanceof SourceHttpError);
    assert.equal(error.cause.excerpt, "");
    assert.equal(error.cause.message, `HTTP 404 da ${CSV_URL}`);
    assert.ok(error.message.endsWith("HTTP 404"));
    return true;
  });
});

void test("exitOnFailure stampa l'errore e chiude il processo a codice 1 anche con un timer ancora acceso", { timeout: 30_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "exit-on-failure-"));
  const script = join(directory, "fallisce.mts");
  const module = pathToFileURL(fileURLToPath(new URL("../scripts/bdap-fetch.ts", import.meta.url))).href;
  await writeFile(
    script,
    [`import { exitOnFailure } from "${module}";`, "setTimeout(() => undefined, 60_000);", 'exitOnFailure(new Error("fallito di proposito"));', ""].join("\n")
  );
  const started = Date.now();
  const result = spawnSync(process.execPath, [script], { encoding: "utf8", timeout: 20_000 });
  assert.equal(result.status, 1, result.stderr);
  assert.ok(result.stderr.includes("fallito di proposito"), "il messaggio è uscito prima della chiusura");
  assert.ok(Date.now() - started < 15_000, "il timer da un minuto non ha tenuto vivo il processo");
});
