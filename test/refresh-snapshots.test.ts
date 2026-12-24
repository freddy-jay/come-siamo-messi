import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { failureReason, leadChanges, leadSentences, renderBody, renderSources, syncChain } from "../scripts/refresh-snapshots.ts";
import { ScriptError } from "../scripts/errors.ts";

void test("l'aggiornamento esegue gli script di npm run sync nell'ordine, anche quelli dei comandi richiamati", () => {
  const commands = {
    sync: "node scripts/sync-a.ts && npm run sync:b && npm run build:leads",
    "sync:b": "node scripts/sync-b.ts && node scripts/sync-c.ts"
  };
  assert.deepEqual(syncChain(commands), ["sync-a", "sync-b", "sync-c"]);
  assert.throws(() => syncChain({}), ScriptError);
});

void test("di una fonte che non risponde resta la riga dell'errore, corta e senza uscire dal codice Markdown", () => {
  assert.equal(
    failureReason("Lettura…\nSourceHttpError: HTTP 404 da https://x.it. Inizio del corpo: <!DOCTYPE html>\n    at a (b.ts:1)\n  status: 404\n}"),
    "SourceHttpError: HTTP 404 da https://x.it"
  );
  assert.equal(
    failureReason("[TypeError: fetch failed] {\n  [cause]: ConnectTimeoutError: Connect Timeout Error (www.istat.it:443)\n      at a (b:1) {\n  }\n}"),
    "ConnectTimeoutError: Connect Timeout Error (www.istat.it:443)"
  );
  assert.equal(failureReason("Lettura…\nfermo qui\n"), "fermo qui");
  assert.equal(failureReason(""), "nessun messaggio");
  assert.equal(failureReason("Error: ` @qualcuno `x"), "Error: @qualcuno x");
  assert.ok(failureReason(`Error: ${"x".repeat(1000)}`).length < 300);
});

void test("il riassunto delle fonti conta riuscite e fallite", () => {
  assert.equal(renderSources(26, []), "Tutti i 26 script di sincronizzazione sono riusciti.");
  const text = renderSources(26, [{ script: "sync-wealth", reason: "HTTP 404" }]);
  assert.match(text, /25 su 26/);
  assert.match(text, /- `sync-wealth`: `HTTP 404`/);
});

void test("delle pagine si riportano solo le frasi di risposta cambiate", () => {
  const page = (figure: string): string =>
    `<p class="home-lead"><b data-lead="x">In Italia il ${figure}\n lavora.</b></p><p class="lead">Uguale.</p><p>${figure}</p>`;
  assert.deepEqual(leadChanges("/lavoro", page("63,2%"), page("63,0%")), [
    { page: "/lavoro", before: "In Italia il 63,2% lavora.", after: "In Italia il 63,0% lavora." }
  ]);
  assert.deepEqual(leadChanges("/lavoro", page("63,2%"), page("63,2%")), []);
  assert.deepEqual(leadSentences('<p class="lead">Fino al <<b>script>2026</b></p>'), ["Fino al 2026"]);
});

void test("la pull request dice se il controllo non passa", () => {
  const text = { table: "| tabella |", leads: [], sources: "Tutti." };
  assert.match(renderBody({ ...text, check: { ready: true, summary: "782 test su 782" } }), /`npm run check` verde: 782 test su 782/);
  const broken = renderBody({ ...text, check: { ready: false, summary: "`npm run check` fallisce" } });
  assert.match(broken, /Da sistemare prima del merge/);
  assert.doesNotMatch(broken, /verde/);
});

void test("il workflow dei dati non fa il merge e dà il token solo al passo che apre la pull request", async () => {
  const workflow = await readFile(new URL("../.github/workflows/refresh-data.yml", import.meta.url), "utf8");
  assert.doesNotMatch(workflow, /gh pr merge|--auto|secrets\./);
  assert.match(workflow, /persist-credentials: false/);
  assert.equal(workflow.split("github.token").length - 1, 1);
});
